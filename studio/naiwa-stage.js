const ease=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u);};

// Widths in metres. Keep both dancers in frame as they separate in the air.
const shots=[
  [0,1.25,.16],[.44,.82,.15],[1.54,.73,.14],[2.61,.78,.13],[3.68,.87,.13],
  [4.40,.94,.15],[5.40,1.64,.16],[5.85,1.58,.15],[6.60,1.48,.15],
  [7.27,1.16,.17],[7.98,.86,.145],[8.23,.87,.145],
];
export function frameDuet(camera,target,t,aspect,radius){
  let i=1;
  while(i<shots.length-1 && t>shots[i][0])i++;
  const [a,w0,z0]=shots[i-1],[b,w1,z1]=shots[i],u=ease((t-a)/(b-a));
  const width=(w0+(w1-w0)*u)*Math.max(1,radius/.68);
  const distance=Math.max(.48,width/aspect)/(2*Math.tan(camera.fov*Math.PI/360));
  target.set(0,0,z0+(z1-z0)*u);
  camera.position.set(1,-.045,.23).normalize().multiplyScalar(distance).add(target);
  camera.aspect=aspect;camera.updateProjectionMatrix();camera.lookAt(target);
}
