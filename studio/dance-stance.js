// Grounded stationary poses on the rehearsal floor. Only the reference model is
// positioned by inverse kinematics. The performing model moves through its motors.
import {ACTION_JOINTS, DEFAULT_Q, clip, springTorque} from "/sim/physics.mjs?v=yaw1";
import config from "/sim/robot-config.json" with {type:"json"};

export function stationaryPoseController(sim, dt) {
  const {mj, model, data, joints, wheelGeoms:[left,right]}=sim;
  const reference=new mj.MjData(model);
  const wheelRadius=model.geom_size[left*3];
  const legs=ACTION_JOINTS.slice(0,4);
  mj.mj_kinematics(model,reference);
  const halfTrack=(reference.geom_xpos[left*3+1]-reference.geom_xpos[right*3+1])/2;
  const targets=[{hip:.26,knee:.51},{hip:.26,knee:.51}];
  let anchor, height=.11, pitch=0, roll=0;

  // Find the leg angles that put both wheels on the floor with the center
  // of mass over the axle at the requested body height and pitch.
  function errorAt(upper,lower) {
    for(const name of ["L1","R1"])reference.qpos[joints[name].q]=upper;
    for(const name of ["L2","R2"])reference.qpos[joints[name].q]=lower;
    mj.mj_kinematics(model,reference);
    mj.mj_comPos(model,reference);
    return [reference.geom_xpos[left*3]-reference.subtree_com[0],
      reference.geom_xpos[left*3+2]-wheelRadius];
  }
  function solveLeg(target,legHeight) {
    let {hip,knee}=target;
    reference.qpos.set([0,0,legHeight,Math.cos(pitch/2),0,Math.sin(pitch/2),0]);
    const step=.001;
    for(let i=0;i<4;i++) {
      const [x,z]=errorAt(hip,knee);
      if(Math.abs(x)+Math.abs(z)<.00001)break;
      const [hx,hz]=errorAt(hip+step,knee),[kx,kz]=errorAt(hip,knee+step);
      const a=(hx-x)/step,b=(kx-x)/step,c=(hz-z)/step,d=(kz-z)/step;
      const det=a*d-b*c;
      if(Math.abs(det)<1e-7)break;
      hip-=(d*x-b*z)/det;
      knee-=(a*z-c*x)/det;
    }
    target.hip=hip;target.knee=knee;
  }
  function apply(action,obs) {
    const [w,x,y,z]=data.qpos.subarray(3,7);
    const yaw=Math.atan2(2*(w*z+x*y),1-2*(y*y+z*z));
    const bodyPitch=Math.asin(clip(2*(w*y-z*x),-1,1));
    const cos=Math.cos(yaw),sin=Math.sin(yaw);
    const axleX=(data.geom_xpos[left*3]+data.geom_xpos[right*3])/2;
    const axleY=(data.geom_xpos[left*3+1]+data.geom_xpos[right*3+1])/2;
    const com=data.subtree_com;
    const lean=((com[0]-axleX)*cos+(com[1]-axleY)*sin)/(com[2]-data.geom_xpos[left*3+2]);
    anchor??={x:axleX,y:axleY,lastX:axleX,lastY:axleY,lastLean:lean};
    const travel=(axleX-anchor.x)*cos+(axleY-anchor.y)*sin;
    const velocity=((axleX-anchor.lastX)*cos+(axleY-anchor.lastY)*sin)/dt;
    const leanRate=(lean-anchor.lastLean)/dt;
    anchor.lastX=axleX;anchor.lastY=axleY;anchor.lastLean=lean;

    const pitchStep=(Math.max(Math.abs(obs[28]),Math.abs(pitch))>.105 ? 2.5 : .35)*dt;
    pitch+=clip(obs[28]-pitch,-pitchStep,pitchStep);
    height+=clip(obs[30]-height,-.05*dt,.05*dt);
    roll+=clip(obs[29]-roll,-.45*dt,.45*dt);
    // A roll about the body's forward axis raises one hip and lowers the other.
    // Solve each leg in its sagittal plane with both wheel contacts on the floor.
    const rise=halfTrack*Math.tan(roll);
    solveLeg(targets[0],height+rise);
    if(roll===0)Object.assign(targets[1],targets[0]);
    else solveLeg(targets[1],height-rise);
    for(const [i,name] of legs.entries()) {
      const upper=i<2,side=i%2;
      const {q,v}=joints[name],position=data.qpos[q],speed=data.qvel[v];
      const hipWorld=data.qpos[joints[legs[side]].q]-bodyPitch;
      const shinWorld=hipWorld+data.qpos[joints[legs[side+2]].q];
      // Vertical wheel Jacobian for BENI's 70 mm thigh and 75 mm shank.
      const dz=.075*Math.sin(shinWorld)-(upper?.07*Math.cos(hipWorld):0);
      const motor=config.motors[name];
      const spring=(motor.spring_scale??0)*springTorque(position);
      const support=data.qfrc_bias[v]-sim.weight*.5*dz-spring;
      const {hip,knee}=targets[side];
      const torque=support+4*((upper?hip:knee)-position)-.08*speed;
      const damping=motor.damping*(upper?1:config.kneeDampingScale);
      action[i]=(position-DEFAULT_Q[name]+(torque+damping*speed)/motor.stiffness)/.25;
    }
    // Catch the center of mass while returning to the entry axle position.
    // Compensate the wheel joint's static friction near changes of direction.
    const torque=-(.8*lean+.08*leanRate+1.2*travel+.25*velocity);
    const compensated=torque+config.motors.LW.frictionloss*Math.tanh(torque/.001);
    const wheelSpeed=(data.qvel[joints.LW.v]+data.qvel[joints.RW.v])/2;
    const balancedSpeed=wheelSpeed+compensated/config.motors.LW.damping;
    // Opposite wheel velocities turn the chassis while the legs track the roll.
    const differential=obs[8] ? halfTrack/wheelRadius*(obs[8]+.7*(obs[8]-obs[2])) : 0;
    action[4]=(balancedSpeed+differential)/20;
    action[5]=(balancedSpeed-differential)/20;
  }
  return {apply,release(){anchor=null;height=.11;pitch=0;roll=0;},dispose(){reference.delete();}};
}
