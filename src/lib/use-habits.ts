import {useState,useEffect} from "react";
import {Alert,AppState} from "react-native";
import {supabase} from "./supabase";
import {achievements,streak,weekActivity} from "./insights";
import {habitDays} from "./habit-days";
import type {UserProfile,Transaction} from "./db";
type Snapshot={today:string;days:string[];badges:string[];spent:boolean;noSpend:boolean};

export function useHabits(uid:string|undefined, tx:Transaction[], profile:UserProfile|null, ready:boolean) {
  const [state,setState]=useState<{uid:string;data:Snapshot}>();
  const [attempt,retry]=useState(0);
  const [failed,setFailed]=useState(false);
  const [busy,setBusy]=useState(false);
  const data=uid && state?.uid===uid ? state.data : undefined;
  const run=data && habitDays(data.days,data.today);
  const log=run??streak(tx);
  const badges=achievements(tx,profile,log).map(b=>data?.badges.includes(b.id)
    ? {...b,unlocked:true,current:Math.max(b.current,b.target),progress:100}:b);
  const earned=data?badges.filter(b=>b.unlocked&&!data.badges.includes(b.id)).map(b=>b.id).join(","):"";
  useEffect(()=>{
    if(!uid||!ready) return;
    let active=true;
    async function sync(){
      const r=await supabase.rpc("tabara_habits",{earned:earned?earned.split(","):[]});
      if(!active||!uid) return;
      setFailed(!!r.error);
      if(!r.error) setState({uid,data:r.data as Snapshot});
    }
    void sync().catch(()=>{if(active)setFailed(true);});
    return ()=>{active=false;};
  },[uid,ready,attempt,earned,tx]);
  useEffect(()=>{
    const reload=()=>retry(n=>n+1);
    const listener=AppState.addEventListener("change",s=>{if(s==="active")reload();});
    const timer=setTimeout(reload,86401000-(Date.now()+28800000)%86400000);
    return ()=>{listener.remove();clearTimeout(timer);};
  },[attempt]);
  async function confirm(){
    if(busy)return;
    setBusy(true);
    try {
      const r=await supabase.rpc("tabara_habits",{check_in:true});
      if(r.error)throw r.error;
    } catch {Alert.alert("Check-in failed","Check your connection and today’s expenses.");}
    finally {retry(n=>n+1);setBusy(false);}
  }
  return {log,badges,week:run?.week??weekActivity(tx),freezes:run?.freezes,
    failed,reload:()=>retry(n=>n+1),noSpend:data?.noSpend,
    available:data&&!data.spent&&!data.noSpend&&!busy,
    ask:()=>Alert.alert("No spend today?","Confirm you haven’t spent any money today.",[
      {text:"Cancel",style:"cancel"},{text:"Confirm",onPress:confirm}])};
}
