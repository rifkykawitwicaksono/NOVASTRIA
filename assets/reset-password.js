(() => {
"use strict";
const SUPABASE_URL="https://elnogtjicbnnvmtdkvyl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY="sb_publishable_eXJER2D0pVt3Yk8nXzelZA_Sctr9AkN";
const $=id=>document.getElementById(id);
const isAdmin=new URLSearchParams(location.search).get("source")==="admin";
const loginUrl=isAdmin?"admin-login.html":"index.html";
if(isAdmin){
 $("resetBack").href="admin-login.html";$("resetBack").textContent="← Kembali ke login admin";
 $("resetFoot").href="admin-login.html";$("resetFoot").textContent="Kembali ke login administrator";
 document.title="Atur Ulang Password Admin — DUKUN CHEAT";
 $("resetDesc").textContent="Gunakan tautan pemulihan khusus administrator. Buat password baru minimal 8 karakter.";
}else{
 $("resetBack").href="index.html";$("resetBack").textContent="← Kembali ke toko";
 $("resetFoot").href="index.html";$("resetFoot").textContent="Kembali ke halaman masuk pelanggan";
 document.title="Atur Ulang Password Pelanggan — DUKUN CHEAT";
}
const client=window.supabase?.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:isAdmin?"dukuncheat_admin_auth":"dukuncheat_customer_auth",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let recoverySessionReady=false,formBound=false;
function message(text,type="error"){const el=$("resetMessage");el.textContent=text;el.className="reset-message show "+type;}
function showForm(){recoverySessionReady=true;$("resetForm").hidden=false;bindForm();}
function bindForm(){
 if(formBound)return;formBound=true;
 $("resetForm").addEventListener("submit",async event=>{
  event.preventDefault();
  if(!recoverySessionReady){message("Sesi pemulihan belum valid. Minta tautan baru.");return;}
  const password=$("newPassword").value,confirm=$("confirmPassword").value;
  if(password.length<8){message("Password minimal 8 karakter.");return;}
  if(password!==confirm){message("Konfirmasi password tidak sama.");return;}
  const button=$("resetSubmit");button.disabled=true;button.textContent="Menyimpan...";
  try{
   const {error}=await client.auth.updateUser({password});
   if(error)throw error;
   await client.auth.signOut();
   $("resetForm").hidden=true;
   message("Password berhasil diperbarui. Silakan masuk kembali melalui halaman login yang sesuai.","success");
  }catch(error){message(error.message||"Password gagal diperbarui. Minta tautan pemulihan baru jika diperlukan.");}
  finally{button.disabled=false;button.textContent="Simpan password baru";}
 });
}
async function init(){
 if(!client){message("Layanan autentikasi tidak termuat. Muat ulang halaman.");return;}
 const params=new URLSearchParams(location.search),hash=new URLSearchParams(location.hash.replace(/^#/,""));
 if(params.get("error")||hash.get("error")){
  const detail=params.get("error_description")||hash.get("error_description")||"Tautan tidak valid atau kedaluwarsa.";
  message(decodeURIComponent(detail.replace(/\+/g," "))+ " Minta tautan baru melalui halaman pemulihan yang sesuai.");
  return;
 }
 client.auth.onAuthStateChange((event,session)=>{
  if(event==="PASSWORD_RECOVERY"&&session){showForm();message("Tautan valid. Silakan buat password baru.","success");}
 });
 const {data,error}=await client.auth.getSession();
 if(error){message("Sesi pemulihan gagal dibaca: "+error.message);return;}
 if(data.session){showForm();message("Sesi pemulihan terdeteksi. Silakan buat password baru.","success");}
 else message("Buka halaman ini melalui tautan pemulihan yang dikirim ke email Anda. Jika tautan sudah kedaluwarsa, minta tautan baru.");
}
init();
})();