// All data stays in this worker. A rehearsal has no connection to the robot transport.
import loadMujoco from "/sim/mujoco.js";
import * as ort from "/sim/ort.mjs";
import config from "/sim/robot-config.json" with {type:"json"};
import {ACTION_JOINTS, HEAD_YAW_ACTION_SCALE, Policy, Simulation} from "/sim/physics.mjs?v=yaw1";

import {stationaryPoseController} from "/assets/dance-stance.js?v=layers1";

function stanceMode(vx,wz,pitch,roll,height,previous) {
  if(Math.abs(vx)>1e-5)return false;
  return Math.abs(roll)>1e-5 || Math.abs(pitch)>1e-5 || Math.abs(height-.11)>1e-5 || (previous && Math.abs(wz)<1e-5);
}

async function asset(path, text=false) {
  const response=await fetch("/sim/"+path);
  if(!response.ok) throw Error("无法载入仿真资源 "+path);
  return text?response.text():new Uint8Array(await response.arrayBuffer());
}

// The balance policy tends to restore a level base even when its pitch command changes.
// Express gravity in the requested pitch frame for grounded choreography; the policy
// still drives the model through its ordinary motors, limits and contact dynamics.
function rehearsalController(policy,sim,stance,initialMode) {
  const yawAction=ACTION_JOINTS.indexOf("head_yaw_joint");
  let holding=initialMode;
  return {
    observationSize:policy.observationSize,
    async predict(obs){
      const target=obs[28];
      const jump=sim.jumpController;
      // A landed jump can still be tracked for readiness. Resume the next
      // gesture once the jump animation is over and the wheels have settled.
      const poseRequested=target || obs[29] || Math.abs(obs[30]-.11)>1e-5;
      const readyToPose=jump.landed && jump.frame<0 &&
        (jump.readyHold>=15 || (poseRequested && jump.age-jump.landAge>=30 && sim.contacts().wheels.every(Boolean)));
      const jumpMotion=jump.tracking && !readyToPose;
      // Keep the rolling policy active through braking and pivots. Anchoring
      // the wheels while the body is still moving makes the chassis rock.
      holding=!jumpMotion && stanceMode(obs[6],obs[8],target,obs[29],obs[30],holding);
      if(target && !holding && !jumpMotion){
        const x=obs[3],z=obs[5],sin=Math.sin(target),cos=Math.cos(target);
        obs[3]=cos*x+sin*z;
        obs[5]=cos*z-sin*x;
      }
      const action=await policy.predict(obs);
      if(holding)stance.apply(action,obs);else stance.release();
      // The score specifies head yaw relative to the base. Send that position to
      // the simulated yaw servo while the learned policy balances the chassis.
      if(!jumpMotion)action[yawAction]=obs[31]/HEAD_YAW_ACTION_SCALE;
      return action;
    },
  };
}

function chassisHeading([w,x,y,z]){
  return Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z));
}

async function rehearse({inputs=[],headingLock=[],jumps=[],interval=.01}) {
  ort.env.wasm.numThreads=1;
  ort.env.wasm.proxy=false;
  ort.env.wasm.wasmPaths=new URL("/sim/",self.location.origin).href;
  const [mj,bytes,xml]=await Promise.all([
    loadMujoco({locateFile:name=>"/sim/"+name}),asset("policy.onnx"),asset("robot.xml",true),
  ]);
  const policy=await Policy.create(ort,bytes);
  mj.FS.mkdir("/robot");mj.FS.mkdir("/robot/meshes");mj.FS.mkdir("/robot/textures");
  const files=[...xml.matchAll(/<(mesh|texture)\b[^>]*\bfile="([^"]+)"/g)].map(
    ([,kind,name])=>(kind==="mesh"?"meshes/":"textures/")+name);
  await Promise.all(files.map(async path=>mj.FS.writeFile("/robot/"+path,await asset(path))));
  const floor='<geom name="dance_floor" type="plane" size="0 0 .05" friction=".95 .005 .0001" condim="3"/>';
  mj.FS.writeFile("/robot/stage.xml",xml.replace("<worldbody>","<worldbody>"+floor));
  const model=mj.MjModel.from_xml_path("/robot/stage.xml");
  const sim=new Simulation(mj,xml,undefined,jumps.length>0,undefined,model);
  const dt=model.opt.timestep*config.decimation;
  const stance=stationaryPoseController(sim,dt);
  try {
    if(Math.abs(dt-interval)>1e-7) throw Error("物理步长与舞谱采样率不匹配");
    sim.reset({p:[0,0,.115],yaw:0});
    let startInStance=false;
    for(let j=0;j<inputs.length && (!jumps.length || j/6<jumps[0].step);j+=6){
      startInStance=stanceMode(inputs[j],inputs[j+1],inputs[j+2],inputs[j+3],inputs[j+4],false);
      if(startInStance || [0,1,3,5].some(k=>Math.abs(inputs[j+k])>1e-5))break;
    }
    if(startInStance){
      sim.data.qpos[2]=.11;
      for(const name of ["L1","R1"])sim.data.qpos[sim.joints[name].q]=.26;
      for(const name of ["L2","R2"])sim.data.qpos[sim.joints[name].q]=.51;
      mj.mj_forward(model,sim.data);
    }
    const controller=rehearsalController(policy,sim,stance,startInStance);
    for(let i=0;i<150;i++) await sim.step(controller,{vx:0,wz:0});
    const parts=sim.visualModel();
    const head=mj.mj_name2id(model,1,"head");
    for(const part of parts) part.isHead=part.body===head;
    self.postMessage({type:"model",parts},parts.flatMap(g=>[g.vertices.buffer,g.normals.buffer,g.uv.buffer,g.faces.buffer]));
    const steps=inputs.length/6;
    const ids=parts.map(p=>p.id),stride=6+ids.length*12;
    // Each recorded pose contains six sensor readings plus the world transforms of all visual meshes.
    const frames=new Float32Array((Math.ceil(steps/2)+1)*stride);
    const {data:d}=sim;
    let lockedHeading=null;
    const headYaw=sim.joints.head_yaw_joint.q;
    const gyro=sim.sensors.imu_gyro,vel=model.sensor_adr[mj.mj_name2id(model,20,"base_vel")];
    const headings=new Float32Array(frames.length/stride);
    const axleXY=new Float32Array(headings.length*2);
    const airborne=jumps.length?new Uint8Array(headings.length):null;
    const [leftWheel,rightWheel]=sim.wheelGeoms;
    function record(index) {
      for(let axis=0;axis<2;axis++){
        axleXY[2*index+axis]=(d.geom_xpos[3*leftWheel+axis]+d.geom_xpos[3*rightWheel+axis])*.5;
      }
      if(airborne)airborne[index]=sim.contacts().wheels.every(contact=>!contact);
      let j=index*stride;
      const [w,x,y,z]=d.qpos.subarray(3,7);
      headings[index]=chassisHeading([w,x,y,z]);
      frames[j++]=d.sensordata[vel];frames[j++]=-d.sensordata[gyro+2];
      frames[j++]=Math.asin(Math.max(-1,Math.min(1,2*(w*y-z*x))));
      frames[j++]=Math.atan2(2*(w*x+y*z),1-2*(x*x+y*y));
      frames[j++]=d.qpos[2];frames[j++]=-d.qpos[headYaw];
      for(const id of ids) {
        frames.set(d.geom_xpos.subarray(id*3,id*3+3),j);j+=3;
        frames.set(d.geom_xmat.subarray(id*9,id*9+9),j);j+=9;
      }
    }
    record(0);
    const triggers=new Set(jumps.map(j=>j.step));
    for(let i=0;i<steps;i++) {
      if(triggers.has(i) && !sim.jump())throw Error("起跳时模型尚未准备好，请增大动作间隔");
      const j=i*6;
      let gimbal=-inputs[j+5];
      if(headingLock[i]){
        const heading=chassisHeading(d.qpos.subarray(3,7));
        lockedHeading??=heading;
        const difference=lockedHeading-heading;
        gimbal=Math.atan2(Math.sin(difference),Math.cos(difference));
        // Lead the position servo slightly while the base is turning.
        gimbal-=d.sensordata[gyro+2]*.035;
      }else lockedHeading=null;
      await sim.step(controller,{vx:inputs[j],wz:-inputs[j+1],pitch:inputs[j+2],roll:inputs[j+3],
        height:inputs[j+4],gimbal});
      if(i%2===1 || i===steps-1) record(Math.ceil((i+1)/2));
      if(i%500===0) self.postMessage({type:"progress",portion:i/steps});
    }
    self.postMessage({type:"ready",frames,headings,axleXY,airborne,stride,frameDt:2*dt},[frames.buffer,headings.buffer,axleXY.buffer]);
  } finally {stance.dispose();sim.dispose();await policy.dispose();}
}
self.onmessage=async({data})=>{
  try {await rehearse(data);}
  catch(e) {self.postMessage({type:"error",message:e.message || String(e)});}
};
