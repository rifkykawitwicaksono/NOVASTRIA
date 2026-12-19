(() => {
"use strict";
const SUPABASE_URL="https://elnogtjicbnnvmtdkvyl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY="sb_publishable_eXJER2D0pVt3Yk8nXzelZA_Sctr9AkN";
const $=id=>document.getElementById(id);
const source=new URLSearchParams(location.search).get("source");
const isAdmin=source==="admin";
const isCustomer=source==="customer"||!isAdmin;
if(isAdmin){
 $("recoveryBack").href="admin-login.html";$("recoveryBack").textContent="← Kembali ke login admin";
 $("recoveryFoot").href="admin-login.html";$("recoveryFoot").textContent="Kembali ke login administrator";
 document.title="Pemulihan Password Admin — DUKUN CHEAT";
}
if(isCustomer){
 $("recoveryBack").href="index.html";$("recoveryBack").textContent="← Kembali ke toko";
 $("recoveryFoot").href="index.html";$("recoveryFoot").textContent="Kembali ke halaman masuk pelanggan";
 document.title="Lupa Password Pelanggan — DUKUN CHEAT";
}
const client=window.supabase?.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:isAdmin?"dukuncheat_admin_auth":"dukuncheat_customer_auth",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
function message(text,type="error"){const el=$("forgotMessage");el.textContent=text;el.className="forgot-message show "+type;}
async function init(){
 if(!client){message("Layanan autentikasi tidak termuat. Muat ulang halaman.");return;}
 $("forgotForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const email=$("forgotEmail").value.trim().toLowerCase();
  const button=$("forgotSubmit");button.disabled=true;button.textContent="Mengirim...";
  try{
   const redirectUrl=new URL("reset-password.html",location.origin);
   redirectUrl.searchParams.set("source",isAdmin?"admin":"customer");
   const {error}=await client.auth.resetPasswordForEmail(email,{redirectTo:redirectUrl.href});
   if(error)throw error;
   message("Jika email tersebut terdaftar, tautan pemulihan telah diminta. Periksa kotak masuk dan folder spam.","success");
  }catch(error){message(error.message||"Permintaan gagal. Periksa email dan coba kembali.");}
  finally{button.disabled=false;button.textContent="Kirim tautan pemulihan";}
 });
}
init();
})();