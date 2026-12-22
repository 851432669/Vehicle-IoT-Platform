import type {EvaluationSummary} from "./session-store";
export function comparison(report:EvaluationSummary,history:EvaluationSummary[]){
 if(!report.suite||!report.failedIds)return;
 const compatible=history.filter(h=>h.at<report.at&&h.mode===report.mode&&h.suite===report.suite&&h.model===report.model&&h.failedIds);
 const prior=compatible.find(h=>h.version!==report.version)||compatible[0];
 if(!prior)return;
 return {prior,added:report.failedIds.filter(id=>!prior.failedIds!.includes(id)),fixed:prior.failedIds!.filter(id=>!report.failedIds!.includes(id))};
}
export function estimate(tokens:number|undefined,rate:string){
 const price=Number(rate);
 return tokens!=null&&Number.isSafeInteger(tokens)&&tokens>=0&&rate.trim()&&Number.isFinite(price)&&price>=0?(price*tokens/1e6).toFixed(6):"未知";
}