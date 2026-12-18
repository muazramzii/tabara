import {test} from "node:test";
import assert from "node:assert/strict";
import {habitDays} from "../src/lib/habit-days.ts";
const date=n=>new Date(Date.UTC(2026,0,n)).toISOString().slice(0,10);
const days=n=>Array.from({length:n},(_,i)=>i+1);
for(const [name,entries,today,expected] of [
 ["duplicates",[1,1],1,[1,1,0]],
 ["still open",[1],2,[1,1,0]],
 ["missed",[1],3,[0,1,0]],
 ["freeze",days(7),9,[7,7,0]],
 ["resume",[...days(7),9],9,[8,8,0]],
 ["two misses",days(7),10,[0,7,0]],
 ["reward once",[...days(7),...days(7).map(n=>n+9)],16,[7,7,0]],
 ["cap",days(60),60,[60,60,3]],
 ["future ignored",days(8),5,[5,5,0]]
]) test(name,()=>{
 const r=habitDays(entries.map(date),date(today));
 assert.deepEqual([r.current,r.best,r.freezes],expected);
});
