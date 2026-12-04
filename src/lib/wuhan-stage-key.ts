import {constants,openSync,fstatSync,readFileSync,closeSync} from "node:fs";
export function readWuhanStageKey(){
 const fd=openSync(process.env.SOCTHINK_WUHAN_STAGE_KEY_FILE||"",constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  const st=fstatSync(fd);
  if(!st.isFile()||(typeof process.getuid!=="function"||st.uid!==process.getuid())||st.nlink!==1||(st.mode&0o077)!==0||(st.mode&0o400)===0||st.size>128)throw Error("key");
  const value=readFileSync(fd,"utf8").trim();
  if(!/^[a-f0-9]{64}$/.test(value))throw Error("key");
  return Buffer.from(value,"hex");
 }finally{closeSync(fd)}
}
