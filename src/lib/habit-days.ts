// Replay unique server dates. A freeze covers a gap without adding a day.
export function habitDays(days:string[], today:string) {
  const ordinal = (s:string) => Date.parse(s+"T00:00:00Z")/86400000;
  const unique = new Set(days.filter(d=>d<=today));
  let last=0, current=0, best=0, freezes=0;
  function bridge(n:number) {
    if (!current) return;
    const gap=Math.max(0,n-last-1);
    if (gap>freezes) current=0;
    freezes=Math.max(0,freezes-gap);
  }
  for(const d of [...unique].sort()) {
    const n=ordinal(d);
    bridge(n);
    last=n;
    current++;
    if(current>best) {
      best=current;
      const bonus=best===30?2:(best===7||best===14||best%30===0)?1:0;
      freezes=Math.min(3,freezes+bonus);
    }
  }
  bridge(ordinal(today));
  const loggedToday=unique.has(today);
  const start=ordinal(today)-(new Date(today+"T00:00:00Z").getUTCDay()+6)%7;
  const week=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((label,i)=>{
    const key=new Date((start+i)*86400000).toISOString().slice(0,10);
    return {label,logged:unique.has(key),isToday:key===today,isFuture:key>today};
  });
  return {week,freezes,current,best,loggedToday,atRisk:!loggedToday&&current>0};
}
