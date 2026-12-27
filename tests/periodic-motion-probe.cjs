// Local diagnostic wrapper for the exact browser periodic motion implementation.
const fs=require('node:fs'),path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
const start=html.indexOf('// BEGIN PERIODIC MOTION'),end=html.indexOf('// END PERIODIC MOTION');
if(start<0||end<=start)throw Error('Periodic motion implementation not found');
const api=new Function(html.slice(start,end)+';return {fitPeriodicWindow,detectPeriodicMotion,detectPeriodicMotionAsync}')();
if(require.main===module){
  const x=JSON.parse(fs.readFileSync(process.argv[2],'utf8'));
  console.log(JSON.stringify(api.detectPeriodicMotion((x.offlineAnalysis||x).frames),null,2));
}
module.exports=api;
