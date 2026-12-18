import {useState,useEffect} from "react";
import {Alert,Button,Image,Modal,ScrollView,Text,TextInput} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import * as Picker from "expo-image-picker";
import {supabase} from "../../lib/supabase";
import {theme} from "../../constants/theme";
import {categoriesFor} from "../../constants/categories";
import {CategoryField} from "./category-field";
import type {Transaction} from "../../lib/db";

type Props={txn:Transaction;uid:string;close:()=>void;remove:()=>void;reload:()=>void};
export function TransactionDetails({txn,uid,close,remove,reload}:Props){
  const [amount,setAmount]=useState(String(txn.amount));
  const [note,setNote]=useState(txn.note??"");
  const [category,setCategory]=useState(txn.category);
  const [image,setImage]=useState<string|null>(null);
  const [busy,setBusy]=useState(true);
  const [failed,setFailed]=useState(false);
  const [attempt,retry]=useState(0);
  useEffect(()=>{
    let active=true;
    setBusy(true);
    async function read(){
      const r=await supabase.from("tabara_receipts").select("jpeg")
        .eq("transaction_id",txn.id).eq("user_id",uid).maybeSingle();
      if(r.error)throw r.error;
      if(active){setFailed(false);setImage(r.data?.jpeg??null);}
    }
    void read().catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setBusy(false);});
    return ()=>{active=false;};
  },[txn.id,uid,attempt]);
  async function write(action:"edit"|"attach"|"detach"){
    if(busy)return;
    setBusy(true);
    try {
      if(action==="edit"){
        if(!/^\d+(\.\d{1,2})?$/.test(amount.trim())||!Number.isFinite(+amount)||+amount<=0){
          Alert.alert("Enter a positive amount with up to two decimal places.");return;
        }
        const r=await supabase.from("transactions").update({category,note:note.trim()||null,amount:+amount})
          .eq("id",txn.id).eq("user_id",uid).select("id").single();
        if(r.error)throw r.error;
        close();
        reload();
      }else if(action==="attach"){
        const pick=await Picker.launchImageLibraryAsync({mediaTypes:["images"],base64:true,quality:0.65});
        if(pick.canceled)return;
        const jpeg=pick.assets[0].base64;
        if(!jpeg||!jpeg.startsWith("/9j/")||jpeg.length>2800000){
          Alert.alert("Choose a JPEG under 2 MB.");return;
        }
        const r=await supabase.from("tabara_receipts").upsert({transaction_id:txn.id,user_id:uid,jpeg});
        if(r.error)throw r.error;
        setImage(jpeg);
      }else{
        const r=await supabase.from("tabara_receipts").delete().eq("transaction_id",txn.id).eq("user_id",uid);
        if(r.error)throw r.error;
        setImage(null);
      }
    } catch {Alert.alert("Couldn’t save changes","Please try again.");}
    finally {setBusy(false);}
  }
  const label={color:theme.text};
  const field={...label,borderWidth:1,borderColor:theme.muted,borderRadius:12,padding:12};
  return <Modal onRequestClose={close} animationType="slide">
    <SafeAreaView style={{flex:1,backgroundColor:theme.bg}}>
      <ScrollView contentContainerStyle={{gap:14,padding:22}} keyboardShouldPersistTaps="handled">
        <Button title="Close" onPress={close}/>
        <Text style={{...label,fontSize:22,fontWeight:"700"}}>Transaction details</Text>
        <Text style={label}>{txn.type.toUpperCase()} · {txn.date.toLocaleString("en-MY")}</Text>
        <Text style={label}>Amount (RM)</Text>
        <TextInput style={field} keyboardType="decimal-pad" value={amount} onChangeText={setAmount}/>
        <CategoryField categories={categoriesFor(txn.type)} value={category} onChange={setCategory}/>
        <Text style={label}>Note</Text>
        <TextInput style={field} value={note} onChangeText={setNote} multiline/>
        <Button title="Save changes" disabled={busy} onPress={()=>write("edit")}/>
        <Text style={label}>Receipt · attachments save immediately</Text>
        {image&&<Image source={{uri:"data:image/jpeg;base64,"+image}} resizeMode="contain" style={{width:"100%",height:350}}/>}
        {failed?<Button title="Retry loading receipt" onPress={()=>retry(n=>n+1)}/>:
          <Button title={image?"Replace receipt":"Attach receipt"} disabled={busy} onPress={()=>write("attach")}/>}
        {image&&<Button title="Remove receipt" disabled={busy} onPress={()=>Alert.alert("Remove receipt?","This deletes the image.",[
          {text:"Cancel",style:"cancel"},{text:"Remove",style:"destructive",onPress:()=>write("detach")}])}/>}
        <Button disabled={busy} title="Delete transaction" color="#B33A36" onPress={remove}/>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}
