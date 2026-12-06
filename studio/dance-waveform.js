// Short PCM windows preserve attacks that disappear in a whole-song thumbnail.
export function analyzeWaveform(buffer){
  const rate=buffer.sampleRate,hop=Math.max(1,Math.round(rate*.005));
  const count=Math.ceil(buffer.length/hop),seconds=hop/rate;
  const top=new Uint8Array(count),bottom=new Uint8Array(count),level=new Uint8Array(count);
  const accents=new Float32Array(count),energy=new Float64Array(count),bassEnergy=new Float64Array(count);
  const alpha=1-Math.exp(-2*Math.PI*170/rate);
  for(let ch=0;ch<buffer.numberOfChannels;ch++){
    const samples=buffer.getChannelData(ch);
    let low=0;
    for(let k=0;k<count;k++){
      const end=Math.min((k+1)*hop,samples.length);
      let hi=0,lo=0,sum=0,bass=0;
      for(let i=k*hop;i<end;i++){
        const x=samples[i];
        hi=Math.max(hi,x);lo=Math.min(lo,x);
        low+=alpha*(x-low);sum+=x*x;bass+=low*low;
      }
      top[k]=Math.max(top[k],Math.round(Math.min(1,hi)*255));
      bottom[k]=Math.max(bottom[k],Math.round(Math.min(1,-lo)*255));
      energy[k]+=sum;bassEnergy[k]+=bass;
    }
  }
  const fast=1-Math.exp(-seconds/.014),slow=1-Math.exp(-seconds/.085);
  let bassFast=0,bassSlow=0,levelFast=0,levelSlow=0;
  for(let k=0;k<count;k++){
    const n=Math.min(hop,buffer.length-k*hop)*buffer.numberOfChannels;
    const bass=Math.sqrt(bassEnergy[k]/n),rms=Math.sqrt(energy[k]/n);
    bassFast+=fast*(bass-bassFast);levelFast+=fast*(rms-levelFast);
    // Rising bass catches kicks; a broadband term also picks up snare and percussion.
    accents[k]=.7*Math.max(0,bassFast-bassSlow)+.3*Math.max(0,levelFast-levelSlow);
    bassSlow+=slow*(bass-bassSlow);levelSlow+=slow*(rms-levelSlow);
    level[k]=Math.round(255*Math.min(1,rms));
  }
  const sorted=accents.slice().sort();
  const reference=Math.max(.002,sorted[Math.floor((count-1)*.995)] || 0);
  const rhythm=Uint8Array.from(accents,a=>{
    const v=a/reference;
    return Math.round(255*(v<=1?.9*v:1-.1*Math.exp(1-v)));
  });
  return {seconds,top,bottom,level,rhythm};
}

// Each column represents its actual interval in the recording. Take extrema
// across that interval so zooming out never skips a narrow transient.
export function paintWave(ctx,data,width,height,timeForX,rhythmView){
  const upper=new Float32Array(width),lower=new Float32Array(width),inside=new Float32Array(width);
  let first=Math.max(0,Math.floor(timeForX(0)/data.seconds));
  for(let x=0;x<width;x++){
    const next=Math.max(0,Math.floor(timeForX(x+1)/data.seconds));
    const end=Math.min(data.top.length,Math.max(first+1,next));
    let hi=0,lo=0,sum=0;
    for(let k=first;k<end;k++){
      hi=Math.max(hi,rhythmView?data.rhythm[k]:data.top[k]);
      lo=Math.max(lo,data.bottom[k]);sum+=data.level[k]*data.level[k];
    }
    upper[x]=hi/255;lower[x]=lo/255;inside[x]=Math.sqrt(sum/Math.max(1,end-first))/255;
    first=next;
  }
  function contour(up,down,mid,scale,color){
    ctx.beginPath();ctx.moveTo(0,mid);
    for(let x=0;x<width;x++)ctx.lineTo(x+.5,mid-up[x]*scale);
    if(down)for(let x=width-1;x>=0;x--)ctx.lineTo(x+.5,mid+down[x]*scale);
    ctx.lineTo(width,mid);ctx.closePath();ctx.fillStyle=color;ctx.fill();
  }
  if(rhythmView){
    const base=height-3,scale=height-8;
    const fill=ctx.createLinearGradient(0,0,0,base);
    fill.addColorStop(0,"#88efd4");fill.addColorStop(1,"#297964");
    contour(upper,null,base,scale,fill);
    ctx.beginPath();
    for(let x=0;x<width;x++){const y=base-upper[x]*scale;if(x===0)ctx.moveTo(.5,y);else ctx.lineTo(x+.5,y);}
    ctx.strokeStyle="#a1eed8";ctx.lineWidth=1;ctx.stroke();
  }else{
    contour(upper,lower,height/2,height*.46,"#427c72");
    contour(inside,inside,height/2,height*.46,"#a3e9d3");
  }
}
