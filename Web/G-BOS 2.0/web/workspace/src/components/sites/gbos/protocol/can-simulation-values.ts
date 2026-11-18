type Rule=Record<string,unknown>;
export type SimulationValue={raw:number;value:number;meaning:string;rangeSource:"protocol"|"bit-width"|"enumeration"};
const invalidMeaning=/无效|未定义|预留|异常|invalid|not available|reserved|undefine|error/i;

/** 同一运行、车辆、信号和采样序号可复现；不同车辆不会共用一组固定值。 */
export function simulationRandom(seed:string):()=>number {
  let state=2166136261;
  for(let i=0;i<seed.length;i++)state=Math.imul(state^seed.charCodeAt(i),16777619);
  const next=()=>{
    state=(state+0x6d2b79f5)|0;
    let value=Math.imul(state^(state>>>15),state|1);
    value^=value+Math.imul(value^(value>>>7),value|61);
    return (value^(value>>>14))>>>0;
  };
  // 53位抽样也覆盖48位编号的低位，不把它们固定为0。
  return ()=>((next()>>>5)*67108864+(next()>>>6))/9007199254740992;
}

/** 范围是物理量范围；先反算可表示的整数码，再随机抽样，避免越界和精度截断。 */
export function simulationValue(rule:Rule,random:()=>number,requested?:number):SimulationValue {
  const length=Number(rule.位长),factor=Number(rule.分辨率),offset=Number(rule.偏移量);
  if(!Number.isInteger(length)||length<1||length>53||!Number.isFinite(factor)||factor===0||!Number.isFinite(offset))throw new Error("模拟数值位长或缩放规则无效");
  const max=2**length-1;
  let low=0,high=max,rangeSource:SimulationValue["rangeSource"]="bit-width";
  const range=String(rule.范围??"").trim();
  if(range&&range!=="/"){
    const number="[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?";
    const parsed=range.replace(/\s/g,"").match(new RegExp(`^(${number})(?:~|～|至|—|–|-)(${number})$`));
    if(!parsed)throw new Error(`无法识别模拟范围：${range}`);
    const min=Number(parsed[1]),maxValue=Number(parsed[2]);
    if(!Number.isFinite(min)||!Number.isFinite(maxValue)||min>maxValue)throw new Error(`模拟范围无效：${range}`);
    const ends=[(min-offset)/factor,(maxValue-offset)/factor].sort((a,b)=>a-b);
    const tolerance=(value:number)=>Number.EPSILON*Math.max(1,Math.abs(value))*8;
    low=Math.max(0,Math.ceil(ends[0]-tolerance(ends[0])));
    high=Math.min(max,Math.floor(ends[1]+tolerance(ends[1])));
    rangeSource="protocol";
  }
  const meanings=new Map<number,string>();
  for(const line of String(rule["描述(中文)"]||rule["描述(英文)"]||"").split(/\r?\n/)){
    const entry=line.match(/^\s*(\d+)\s*[=＝]\s*(.+?)\s*$/);
    if(entry)meanings.set(Number(entry[1]),entry[2]);
  }
  const defined=[...meanings].filter(([raw,meaning])=>raw>=low&&raw<=high&&!invalidMeaning.test(meaning)).map(([raw])=>raw);
  const excluded=[...meanings].filter(([raw,meaning])=>raw>=low&&raw<=high&&invalidMeaning.test(meaning)).map(([raw])=>raw).sort((a,b)=>a-b);
  const count=defined.length||high-low+1-excluded.length;
  if(count<=0)throw new Error(`信号没有可模拟的有效值：${String(rule.报文名称||rule.Signal)}`);
  let raw:number;
  if(defined.length)rangeSource="enumeration";
  if(requested!==undefined){
    raw=Math.round((requested-offset)/factor);
    if(!Number.isFinite(raw)||raw<low||raw>high||excluded.includes(raw)||(defined.length>0&&!defined.includes(raw)))
      throw new Error(`指定模拟值不在协议有效范围：${String(rule.报文名称||rule.Signal)}`);
  }
  else {
    const draw=random();
    if(!Number.isFinite(draw)||draw<0||draw>=1)throw new Error("模拟随机数必须在[0,1)内");
    if(defined.length)raw=defined[Math.floor(draw*defined.length)];
    else {
      raw=low+Math.floor(draw*count);
      for(const code of excluded)if(code<=raw)raw++;
    }
  }
  return {raw,value:raw*factor+offset,meaning:meanings.get(raw)||"",rangeSource};
}
