const SUPABASE_URL="https://elnogtjicbnnvmtdkvyl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY="sb_publishable_eXJER2D0pVt3Yk8nXzelZA_Sctr9AkN";
const $=id=>document.getElementById(id);
const money=n=>new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(Number(n||0));
const priceLabel=n=>n===null||n===undefined?"Belum ditetapkan":money(n);
const date=v=>v?new Date(v).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"}):"-";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const db=window.supabase?.createClient(SUPABASE_URL,SUPABASE_PUBLISHABLE_KEY,{auth:{storageKey:"dukuncheat_admin_auth",persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
let activeProductGame="free fire",storeGames=[];
let members=[],payments=[],commissions=[],payouts=[],products=[],productDetails=new Map(),productOperationalStatuses=new Map(),productGames=new Map(),overview={},sales=[],storeOrders=[],payoutRequests=[],salesSummary={},walletDeposits=[],allTransactions=[],referralProgress=[],referralBonusBatches=[],siteAnnouncements=[],cheatKeys=[];
const panzzAutoStarted=new Set(),panzzAutoBlocked=new Set();
let panzzProductsSyncing=false;
function notice(message,type=""){const el=$("adminNotice");el.textContent=message;el.className="admin-alert "+type;}
function badge(status){return '<span class="admin-badge '+esc(status)+'">'+esc(({active:"Aktif",inactive:"Nonaktif",none:"Belum ada",pending:"Menunggu",verified:"Terverifikasi",rejected:"Ditolak",approved:"Disetujui",paid:"Dibayar",blocked:"Diblokir",pending_payment:"Menunggu pembayaran",pending_verification:"Menunggu verifikasi",processing:"Diproses",completed:"Selesai",cancelled:"Dibatalkan"}[status]||status))+'</span>';}
async function rpc(name,args={}){const r=await db.rpc(name,args);if(r.error)throw r.error;return r.data;}
async function start(){
  $("adminLogout").addEventListener("click",logout);
  $("refreshAll").addEventListener("click",loadAll);
  $("panzzCheck")?.addEventListener("click",()=>runPanzz("health"));
  $("providerTest")?.addEventListener("click",async()=>{
    $("panzzNotice").textContent="Tes provider dijalankan melalui koneksi PANZZ yang sama...";
    await runPanzz("health");
    const source=$("panzzNotice").textContent;
    const target=$("providerNotice");
    target.className="admin-alert "+($("panzzNotice").classList.contains("success")?"success":"error");
    target.textContent="Hasil tes PANZZ: "+source;
  });
  $("providerOpenSupplier")?.addEventListener("click",()=>showTab("supplier"));
  $("panzzProducts")?.addEventListener("click",()=>runPanzz("products"));
  $("panzzBalance")?.addEventListener("click",()=>runPanzz("balance"));
  ["supplierPriceBase","supplierResellerMarkup","supplierPublicMultiplier","supplierRounding"].forEach(id=>$(id)?.addEventListener("input",updateSupplierPricePreview));
  $("supplierPriceReset")?.addEventListener("click",resetSupplierPricePreview);
  updateSupplierPricePreview();
  document.querySelectorAll("[data-tab]").forEach(b=>b.addEventListener("click",()=>showTab(b.dataset.tab)));
  $("memberSearch").addEventListener("input",renderMembers);$("memberFilter").addEventListener("change",renderMembers);
  $("paymentFilter").addEventListener("change",renderPayments);$("paymentSearch").addEventListener("input",renderPayments);
  $("productSearch").addEventListener("input",renderProducts);$("productVisibility").addEventListener("change",renderProducts);$("productPlatformFilter")?.addEventListener("change",renderProducts);
  document.querySelectorAll("[data-product-column-toggle]").forEach(input=>input.addEventListener("change",()=>{
    const settings=productColumnSettings();settings[input.dataset.productColumnToggle]=input.checked;
    try{localStorage.setItem("dukun-admin-product-columns",JSON.stringify(settings));}catch{}
    applyProductColumnSettings();
  }));
  $("productGameTabs").addEventListener("click",event=>{const b=event.target.closest("[data-product-game]");if(!b)return;activeProductGame=b.dataset.productGame;renderProductGameTabs();renderProducts();});
  $("gameMasterForm").addEventListener("submit",saveGameMaster);
  $("gameMasterBody").addEventListener("click",handleGameMasterAction);
  $("paymentType").addEventListener("change",()=>{$("paymentAmount").value=$("paymentType").value==="referral"?150000:100000;});
  $("paymentForm").addEventListener("submit",createPayment);
  $("payoutForm").addEventListener("submit",createPayout);
  $("productForm").addEventListener("submit",saveProduct);
  $("cheatKeyForm").addEventListener("submit",saveCheatKeys);
  $("cheatKeyProduct").addEventListener("change",populateCheatKeyVariants);
  $("cheatKeySearch").addEventListener("input",renderCheatKeys);
  $("cheatKeyStatusFilter").addEventListener("change",renderCheatKeys);
  $("announcementForm").addEventListener("submit",saveAnnouncement);
  $("resetAnnouncement").addEventListener("click",resetAnnouncementForm);
$("saleForm").addEventListener("submit",createSale);
  $("paymentSettingsForm").addEventListener("submit",savePaymentSettings);
  $("maintenanceForm").addEventListener("submit",saveMaintenanceSettings);
  $("resetProduct").addEventListener("click",resetProductForm);
  $("initializeProductDetails").addEventListener("click",initializeExistingProductDetails);
  $("autoFillProductContent").addEventListener("click",autoFillProductContent);
  if(!db){notice("Supabase JS tidak termuat. Periksa koneksi internet lalu muat ulang.","error");return;}
  const {data,error}=await db.auth.getSession();
  if(error||!data.session){location.replace("admin-login.html?next=admin");return;}
  $("adminIdentity").textContent="Login sebagai "+(data.session.user.email||"akun terautentikasi");
  try{
    const allowed=await rpc("is_novastria_admin");
    if(allowed!==true){notice("Akses ditolak. Akun ini tidak memiliki hak Admin DUKUN CHEAT. Silakan gunakan akun admin.","error");$("adminIdentity").textContent="Akun bukan admin";setTimeout(()=>location.replace("admin-login.html?reason=not-admin"),1200);return;}
    $("adminPanel").hidden=false;notice("Hak admin terverifikasi. Memuat modul operasional...","success");
    await loadAll();
    setInterval(async()=>{try{storeOrders=await rpc("admin_list_store_orders")||[];renderStoreOrders();}catch(refreshError){console.warn("Pembaruan pesanan otomatis gagal:",refreshError.message||refreshError);}},30000);
  }catch(e){notice("Gagal memeriksa hak admin / memuat sistem: "+e.message+". Pastikan setup-admin.sql dan admin-controller-v2.sql sudah dijalankan.","error");}
}
function showTab(name){
  document.querySelectorAll("[data-tab]").forEach(b=>b.classList.toggle("active",b.dataset.tab===name));
  document.querySelectorAll(".admin-section").forEach(s=>s.hidden=s.id!=="tab-"+name);
  // Saat tab Manajemen Supplier dibuka, sinkronkan katalog melalui endpoint /products.
  // Tidak menjalankan tes saldo/koneksi /balance karena bukan prasyarat katalog.
  if(name==="supplier")void runPanzz("products");
}
async function loadAll(){
  notice("Memperbarui data admin...");
  const tasks=[
    ["members","admin_list_members"],["overview","admin_get_overview"],["payments","admin_list_payments"],
    ["commissions","admin_list_commissions"],["referralProgress","admin_list_referral_reward_progress"],["referralBonusBatches","admin_list_referral_bonus_batches"],["payouts","admin_list_payouts"],["products","admin_list_products"],["sales","admin_list_sales"],["storeOrders","admin_list_store_orders"],["salesSummary","admin_get_sales_summary"],["payoutRequests","admin_list_payout_requests"],["walletDeposits","admin_list_wallet_deposits"],["allTransactions","admin_list_all_transactions"],["cheatKeys","admin_list_cheat_keys"],["paymentSettings","admin_get_payment_settings"],["audit","admin_list_audit"]
  ];
  const results=await Promise.all(tasks.map(async ([key,fn])=>{try{return [key,await rpc(fn)];}catch(e){return [key,{__error:e.message}];}}));
  const errors=[];
  try{const {data,error}=await db.from("store_games").select("id,name,sort_order,is_active").order("sort_order").order("name");if(error)throw error;storeGames=data||[];}catch(e){errors.push("master game: "+e.message);}
  for(const [key,value] of results){
    if(value&&value.__error){errors.push(key+": "+value.__error);continue;}
    if(key==="overview")overview=value||{};
    else if(key==="members")members=value||[];
    else if(key==="payments")payments=value||[];
    else if(key==="commissions")commissions=value||[];
    else if(key==="referralProgress")referralProgress=value||[];
    else if(key==="referralBonusBatches")referralBonusBatches=value||[];
    else if(key==="payouts")payouts=value||[];
    else if(key==="products")products=value||[];
    else if(key==="sales")sales=value||[];
    else if(key==="storeOrders")storeOrders=value||[];
    else if(key==="salesSummary")salesSummary=value||{};
    else if(key==="payoutRequests")payoutRequests=value||[];
    else if(key==="walletDeposits")walletDeposits=value||[];
    else if(key==="allTransactions")allTransactions=value||[];
    else if(key==="cheatKeys")cheatKeys=value||[];
    else if(key==="audit")renderAudit(value||[]);
  }
  try{
    const {data:storeRows,error:storeError}=await db.from("store_products").select("*").order("sort_order").order("product").order("variant");
    if(storeError)throw storeError;
    products=storeRows||[];
    const {data:supplierRows,error:supplierError}=await db.from("store_product_supplier_data").select("*");
    if(supplierError)throw supplierError;
    const supplierByProduct=new Map((supplierRows||[]).map(row=>[row.store_product_id,row]));
    products=products.map(p=>({...p,supplier_code:supplierByProduct.get(p.id)?.supplier_code??null,supplier_price:supplierByProduct.get(p.id)?.supplier_price??null,
      supplier_product_id:supplierByProduct.get(p.id)?.supplier_product_id??null,
      supplier_variant_id:supplierByProduct.get(p.id)?.supplier_variant_id??null,
      supplier_stock:supplierByProduct.get(p.id)?.supplier_stock??null,
      supplier_status:supplierByProduct.get(p.id)?.supplier_status??null}));
  }catch(productError){errors.push("produk/supplier: "+productError.message);}
  try{
    const {data:detailRows,error:detailError}=await db.from("store_product_details").select("product,platform,game,operational_status");
    if(detailError)throw detailError;
    productDetails=new Map((detailRows||[]).map(d=>[d.product,d.platform||""]));productOperationalStatuses=new Map((detailRows||[]).map(d=>[d.product,d.operational_status||"unknown"]));productGames=new Map((detailRows||[]).map(d=>[d.product,d.game||"Free Fire"]));
  }catch(detailError){productDetails=new Map();productOperationalStatuses=new Map();productGames=new Map();errors.push("platform/status produk: "+detailError.message);}
  try{await loadAnnouncements();}catch(e){errors.push("pengumuman: "+e.message);}
  try{await loadMaintenanceSettings();}catch(e){errors.push("maintenance: "+e.message);}
  renderAll();renderGameMaster();renderProductGameTabs();populateProductGameSelect();populateCheatKeyProducts();renderCheatKeys();
  if(errors.length)notice("Sebagian modul gagal dimuat: "+errors.join(" | "), "error");
  else notice("Semua modul berhasil diperbarui dari Supabase.","success");
}
function renderAll(){renderAnnouncements();renderStats();renderMembers();renderMemberOptions();renderPayments();renderCommissions();renderReferralRewards();renderPayouts();renderProducts();renderSales();renderStoreOrders();renderPayoutRequests();renderWalletDeposits();renderAllTransactions();renderReports();}

async function loadMaintenanceSettings(){
  const {data,error}=await db.from("site_maintenance").select("enabled,message,updated_at").eq("id",1).single();
  if(error)throw error;
  $("maintenanceEnabled").checked=!!data.enabled;
  $("maintenanceMessage").value=data.message||"Website sedang dalam pemeliharaan. Silakan kembali beberapa saat lagi.";
  $("maintenanceStatus").className="admin-alert "+(data.enabled?"error":"success");
  $("maintenanceStatus").textContent=(data.enabled?"MAINTENANCE AKTIF":"WEBSITE NORMAL")+" · Terakhir diubah: "+date(data.updated_at);
}
async function saveMaintenanceSettings(event){
  event.preventDefault();
  const enabled=$("maintenanceEnabled").checked;
  const message=$("maintenanceMessage").value.trim()||"Website sedang dalam pemeliharaan. Silakan kembali beberapa saat lagi.";
  if(enabled&&!confirm("Aktifkan maintenance untuk semua pengunjung? Website publik akan menampilkan halaman maintenance."))return;
  if(!enabled&&!confirm("Nonaktifkan maintenance dan tampilkan kembali toko kepada pengunjung?"))return;
  const button=$("saveMaintenance");button.disabled=true;button.textContent="Menyimpan...";
  try{
    const {data:userData}=await db.auth.getUser();
    const {data,error}=await db.from("site_maintenance").update({enabled,message,updated_at:new Date().toISOString(),updated_by:userData?.user?.id||null}).eq("id",1).select("enabled,message,updated_at").single();
    if(error)throw error;
    $("maintenanceEnabled").checked=!!data.enabled;
    $("maintenanceMessage").value=data.message||message;
    $("maintenanceStatus").className="admin-alert success";
    $("maintenanceStatus").textContent=(data.enabled?"MAINTENANCE AKTIF":"WEBSITE NORMAL")+" · Pengaturan berhasil disimpan. Perubahan publik berlaku tanpa deploy ulang.";
    notice("Pengaturan maintenance berhasil diperbarui.","success");
  }catch(error){
    $("maintenanceStatus").className="admin-alert error";
    $("maintenanceStatus").textContent="Gagal menyimpan: "+error.message;
    notice("Gagal menyimpan pengaturan maintenance: "+error.message,"error");
  }finally{button.disabled=false;button.textContent="Simpan Pengaturan Maintenance";}
}
async function loadAnnouncements(){
  const {data,error}=await db.from("site_announcements").select("id,message,is_active,sort_order,created_at,updated_at").order("sort_order").order("created_at");
  if(error)throw error;
  siteAnnouncements=data||[];
  renderAnnouncements();
}
function renderAnnouncements(){
  const body=$("announcementsBody");if(!body)return;
  body.innerHTML=siteAnnouncements.length?siteAnnouncements.map(a=>'<tr><td>'+esc(a.message)+'</td><td>'+esc(a.sort_order)+'</td><td>'+badge(a.is_active?"active":"inactive")+'</td><td>'+esc(date(a.updated_at||a.created_at))+'</td><td><div class="admin-actions"><button type="button" data-ann-edit="'+esc(a.id)+'">Edit</button><button type="button" data-ann-toggle="'+esc(a.id)+'">'+(a.is_active?"Nonaktifkan":"Aktifkan")+'</button><button type="button" class="admin-danger" data-ann-delete="'+esc(a.id)+'">Hapus</button></div></td></tr>').join(""):'<tr><td colspan="5" class="admin-empty">Belum ada pengumuman. Tambahkan pesan pertama di atas.</td></tr>';
  body.querySelectorAll("[data-ann-edit]").forEach(b=>b.addEventListener("click",()=>editAnnouncement(b.dataset.annEdit)));
  body.querySelectorAll("[data-ann-toggle]").forEach(b=>b.addEventListener("click",()=>toggleAnnouncement(b.dataset.annToggle)));
  body.querySelectorAll("[data-ann-delete]").forEach(b=>b.addEventListener("click",()=>deleteAnnouncement(b.dataset.annDelete)));
}
function resetAnnouncementForm(){
  $("announcementForm").reset();$("announcementId").value="";$("announcementSort").value=0;$("announcementActive").checked=true;
  $("announcementEditorTitle").textContent="Tambah Pengumuman";$("saveAnnouncement").textContent="Publikasikan pengumuman";
}
function editAnnouncement(id){
  const a=siteAnnouncements.find(x=>x.id===id);if(!a)return;
  $("announcementId").value=a.id;$("announcementMessage").value=a.message;$("announcementSort").value=a.sort_order??0;$("announcementActive").checked=!!a.is_active;
  $("announcementEditorTitle").textContent="Edit Pengumuman";$("saveAnnouncement").textContent="Simpan perubahan";showTab("announcements");$("announcementMessage").focus();window.scrollTo({top:0,behavior:"smooth"});
}
async function saveAnnouncement(e){
  e.preventDefault();const id=$("announcementId").value||null;const message=$("announcementMessage").value.trim();const sort=Number($("announcementSort").value||0);
  if(message.length<3||message.length>500){notice("Isi pengumuman harus 3 sampai 500 karakter.","error");return;}
  if(!Number.isInteger(sort)){notice("Urutan tampil harus berupa bilangan bulat.","error");return;}
  const button=$("saveAnnouncement");button.disabled=true;
  try{
    const payload={message,is_active:$("announcementActive").checked,sort_order:sort};
    const result=id?await db.from("site_announcements").update(payload).eq("id",id):await db.from("site_announcements").insert(payload);
    if(result.error)throw result.error;
    resetAnnouncementForm();await loadAnnouncements();notice("Pengumuman berhasil disimpan.","success");
  }catch(err){notice("Gagal menyimpan pengumuman: "+err.message,"error");}
  finally{button.disabled=false;}
}
async function toggleAnnouncement(id){
  const a=siteAnnouncements.find(x=>x.id===id);if(!a)return;
  try{const {error}=await db.from("site_announcements").update({is_active:!a.is_active}).eq("id",id);if(error)throw error;await loadAnnouncements();notice("Status pengumuman diperbarui.","success");}
  catch(e){notice("Gagal mengubah status: "+e.message,"error");}
}
async function deleteAnnouncement(id){
  const a=siteAnnouncements.find(x=>x.id===id);if(!a||!confirm("Hapus pengumuman ini?"))return;
  try{const {error}=await db.from("site_announcements").delete().eq("id",id);if(error)throw error;await loadAnnouncements();if($("announcementId").value===id)resetAnnouncementForm();notice("Pengumuman dihapus.","success");}
  catch(e){notice("Gagal menghapus pengumuman: "+e.message,"error");}
}

function renderStats(){
  $("statMembers").textContent=overview.members??members.length;
  $("statReferral").textContent=overview.referral_active??members.filter(m=>m.referral_status==="active").length;
  $("statReseller").textContent=overview.reseller_active??members.filter(m=>m.reseller_status==="active").length;
  $("statPending").textContent=overview.pending_payments??payments.filter(p=>p.status==="pending").length;
  // Tampilan sementara: pendapatan membership terverifikasi ditampilkan Rp0. Data database tidak diubah.
  $("statRevenue").textContent=money(0);
  const availableByMember=new Map();
  referralProgress.forEach(p=>availableByMember.set(p.referrer_id,Math.max(availableByMember.get(p.referrer_id)||0,Number(p.available_balance||0))));
  const totalAvailable=[...availableByMember.values()].reduce((sum,value)=>sum+value,0);
  const totalBonus=referralBonusBatches.reduce((sum,b)=>sum+Number(b.bonus_amount||0),0);
  $("statCommission").textContent=money(totalAvailable);
  $("statPayout").textContent=money(overview.paid_commission);
  $("statReferralBatches").textContent=referralBonusBatches.length.toLocaleString("id-ID");
  $("statReferralReserve").textContent=money(totalBonus);
  $("statProducts").textContent=products.filter(p=>p.is_active).length;
  $("dashboardSummary").textContent="Saat ini terdapat "+members.length+" profil anggota, "+payments.filter(p=>p.status==="pending").length+" pembayaran menunggu verifikasi, "+referralBonusBatches.length+" kelompok bonus referral telah terbentuk dengan total bonus bersih "+money(totalBonus)+", serta "+products.length+" produk katalog. Periksa bukti pembayaran sebelum melakukan verifikasi.";
}
function renderMembers(){
  const q=$("memberSearch").value.trim().toLowerCase(),filter=$("memberFilter").value;
  const list=members.filter(m=>{
    const text=[m.full_name,m.email,m.phone,m.referral_code].join(" ").toLowerCase();
    const ok=filter==="referral"?m.referral_status==="active":filter==="reseller"?m.reseller_status==="active":filter==="none"?m.referral_status==="none"&&m.reseller_status==="none":true;
    return text.includes(q)&&ok;
  });
  $("membersBody").innerHTML=list.length?list.map(m=>'<tr><td><strong>'+esc(m.full_name||"Tanpa nama")+'</strong><small>'+esc(m.email)+'</small><small>'+esc(date(m.created_at))+'</small></td><td>'+esc(m.phone||"-")+'</td><td>'+esc(m.referral_code||"-")+'</td><td><small>'+esc(m.referred_by||"Tidak ada / tidak diketahui")+'</small></td><td>'+badge(m.referral_status)+'</td><td>'+badge(m.reseller_status)+'</td></tr>').join(""):'<tr><td colspan="6" class="admin-empty">Tidak ada anggota yang cocok.</td></tr>';
}
function renderMemberOptions(){
  const options=members.map(m=>'<option value="'+esc(m.id)+'">'+esc((m.full_name||m.email)+" — "+m.email)+'</option>').join("");
  $("paymentUser").innerHTML='<option value="">Pilih anggota</option>'+options;
  const balances=new Map();
  referralProgress.forEach(p=>balances.set(p.referrer_id,Math.max(balances.get(p.referrer_id)||0,Number(p.available_balance||0))));
  const payees=[...balances].filter(([,v])=>v>0).map(([id,v])=>{const m=members.find(x=>x.id===id);return m?'<option value="'+esc(id)+'">'+esc((m.full_name||m.email)+" — tersedia "+money(v))+'</option>':"";}).join("");
  $("payoutUser").innerHTML='<option value="">Pilih penerima komisi</option>'+payees;
  $("saleUser").innerHTML='<option value="">Pelanggan umum</option>'+members.map(m=>'<option value="'+esc(m.id)+'">'+esc((m.full_name||m.email)+" — "+m.email)+'</option>').join("");
}
async function createPayment(e){
  e.preventDefault();
  const user=$("paymentUser").value,type=$("paymentType").value,amount=Number($("paymentAmount").value);
  if(!user||!Number.isFinite(amount)||amount<=0){notice("Pilih anggota dan nominal pembayaran yang benar.","error");return;}
  const b=e.submitter;b.disabled=true;
  try{
    await rpc("admin_create_payment",{p_user_id:user,p_type:type,p_amount:amount,p_method:$("paymentMethod").value.trim(),p_reference:$("paymentReference").value.trim()||null,p_proof_url:null,p_notes:$("paymentNotes").value.trim()||null});
    $("paymentForm").reset();$("paymentAmount").value=150000;await loadAll();showTab("payments");
    notice("Pembayaran dicatat dengan status MENUNGGU. Verifikasi setelah bukti diperiksa.","success");
  }catch(err){notice("Gagal mencatat pembayaran: "+err.message,"error");}
  finally{b.disabled=false;}
}
function renderPayments(){
  const q=$("paymentSearch").value.trim().toLowerCase(),filter=$("paymentFilter").value;
  const list=payments.filter(p=>(!filter||p.status===filter)&&[p.email,p.full_name,p.reference_code,p.payment_method].join(" ").toLowerCase().includes(q));
  $("paymentsBody").innerHTML=list.length?list.map(p=>{
     const proof=p.proof_url?"Tersimpan (tautan tidak ditampilkan)":"Tidak ada";
    const actions=p.status==="pending"?'<div class="admin-actions"><button data-review="verified" data-id="'+esc(p.id)+'">Verifikasi</button><button class="admin-danger" data-review="rejected" data-id="'+esc(p.id)+'">Tolak</button></div>':badge(p.status);
    return '<tr><td><strong>'+esc(p.full_name||"-")+'</strong><small>'+esc(p.email)+'</small></td><td>'+esc(p.membership_type==="referral"?"Referral Member":"Reseller Member")+'</td><td>'+money(p.amount)+'<small>'+esc(p.payment_method)+'</small></td><td>'+esc(p.reference_code||"-")+'<small>'+proof+'</small></td><td>'+badge(p.status)+'</td><td>'+esc(date(p.created_at))+'</td><td>'+actions+'</td></tr>';
  }).join(""):'<tr><td colspan="7" class="admin-empty">Belum ada pembayaran.</td></tr>';
  $("paymentsBody").querySelectorAll("[data-review]").forEach(b=>b.addEventListener("click",()=>reviewPayment(b.dataset.id,b.dataset.review)));
}
async function reviewPayment(id,decision){
  const verb=decision==="verified"?"VERIFIKASI":"TOLAK";
  if(!confirm("Yakin "+verb+" pembayaran ini? "+(decision==="verified"?"Membership akan diaktifkan. Progress bonus referral dihitung sesuai jalur dan transaksi yang memenuhi syarat.":"Status pembayaran menjadi ditolak.")))return;
  const notes=prompt("Catatan admin (opsional):")||null;
  try{await rpc("admin_review_payment",{p_payment_id:id,p_decision:decision,p_notes:notes});await loadAll();notice("Pembayaran berhasil diproses: "+decision+".","success");}
  catch(e){notice("Gagal memproses pembayaran: "+e.message,"error");}
}
function renderCommissions(){
  $("commissionsBody").innerHTML=commissions.length?commissions.map(c=>'<tr><td><strong>'+esc(c.full_name||"-")+'</strong><small>'+esc(c.email)+'</small></td><td>'+esc(c.referred_email)+'</td><td>'+money(c.amount)+'</td><td>'+esc(date(c.created_at))+'</td></tr>').join(""):'<tr><td colspan="4" class="admin-empty">Belum ada komisi. Komisi dibuat ketika referral baru membayar dan pembayaran diverifikasi.</td></tr>';
}
function renderReferralRewards(){
  const progressBody=$("referralProgressBody");
  if(progressBody){
    progressBody.innerHTML=referralProgress.length?referralProgress.map(p=>{
      const threshold=Number(p.threshold|| (p.referral_path==="reseller"?15:30));
      const current=Math.max(0,Math.min(threshold-1,Number(p.current_progress||0)));
      const path=p.referral_path==="reseller"?"Reseller":"Pelanggan";
      return '<tr><td><strong>'+esc(p.full_name||"-")+'</strong><small>'+esc(p.email)+'</small></td><td>'+path+'</td><td>'+Number(p.qualified_total||0).toLocaleString("id-ID")+'</td><td>'+current+'/'+threshold+' <small>Kurang '+Math.max(0,Number(p.next_batch_remaining||threshold))+' orang</small></td><td>'+Number(p.batch_count||0).toLocaleString("id-ID")+'</td><td>'+money(p.bonus_total)+'</td><td>'+money(p.available_balance)+'</td><td>'+badge(p.is_blocked?"blocked":"active")+'</td></tr>';
    }).join(""):'<tr><td colspan="8" class="admin-empty">Belum ada referral yang memenuhi kriteria transaksi.</td></tr>';
  }
  const batchesBody=$("referralBonusBatchesBody");
  if(batchesBody){
    batchesBody.innerHTML=referralBonusBatches.length?referralBonusBatches.map(b=>'<tr><td><strong>'+esc(b.full_name||"-")+'</strong><small>'+esc(b.email)+'</small></td><td>'+ (b.referral_path==="reseller"?"Reseller":"Pelanggan") +'</td><td>#'+Number(b.batch_number)+'</td><td>'+Number(b.referral_count)+'</td><td>'+money(b.bonus_amount)+'</td><td>'+esc(date(b.created_at))+'</td></tr>').join(""):'<tr><td colspan="6" class="admin-empty">Belum ada kelompok bonus referral.</td></tr>';
  }
}
async function createPayout(e){
  e.preventDefault();const user=$("payoutUser").value,amount=Number($("payoutAmount").value);
  if(!user||!amount||amount<=0){notice("Pilih penerima dan nominal pencairan.","error");return;}
  if(!confirm("Konfirmasi bahwa dana "+money(amount)+" sudah benar-benar ditransfer ke penerima?"))return;
  const b=e.submitter;b.disabled=true;
  try{await rpc("admin_record_payout",{p_user_id:user,p_amount:amount,p_reference:$("payoutReference").value.trim()||null,p_notes:$("payoutNotes").value.trim()||null});$("payoutForm").reset();await loadAll();showTab("commissions");notice("Pencairan komisi berhasil dicatat.","success");}
  catch(err){notice("Gagal mencatat pencairan: "+err.message,"error");}
  finally{b.disabled=false;}
}
function renderPayouts(){
  $("payoutsBody").innerHTML=payouts.length?payouts.map(p=>'<tr><td><strong>'+esc(p.full_name||"-")+'</strong><small>'+esc(p.email)+'</small></td><td>'+money(p.amount)+'</td><td>'+esc(p.payment_reference||"-")+'</td><td>'+esc(date(p.paid_at||p.created_at))+'</td><td>'+badge(p.status)+'</td></tr>').join(""):'<tr><td colspan="5" class="admin-empty">Belum ada pencairan komisi.</td></tr>';
}
function productPlatformRank(name){
  const n=String(name||"").toLowerCase();
  if(/\broot\b|rooted|root access/.test(n))return 3;
  if(/android\s*(?:&|dan|and)\s*ios|ios\s*(?:&|dan|and)\s*android/.test(n))return 2;
  if(/\bios\b|iphone|ipad|gbox|esign/.test(n))return 1;
  if(/android|\bapk\b/.test(n))return 0;
  return 6;
}
function productPlatformLabel(p){
  const name=String(p?.product||"");
  const stored=String(productDetails.get(name)||"").trim();
  const normalized=stored.toLowerCase();
  if(normalized==="pc/laptop"||normalized==="pc"||normalized==="laptop")return "PC/Laptop";
  if(normalized==="root")return "Root Android";
  if(["Root Android","Root iOS","Root Android & iOS","Android","iOS","Android & iOS","PC/Laptop"].includes(stored))return stored;
  if(/\broot\b|rooted|root access/i.test(name))return "Root Android";
  const rank=productPlatformRank(name);
  return rank===0?"Android":rank===1?"iOS":rank===2?"Android & iOS":rank===3?"Root Android":"Belum diklasifikasikan";
}
function productPlatformRankFromRow(p){
  const label=productPlatformLabel(p);
  return ({"Android":0,"iOS":1,"Android & iOS":2,"Root Android":3,"Root iOS":4,"Root Android & iOS":5,"PC/Laptop":6})[label]??7;
}
function compareProductGroups(a,b){
  return productPlatformRankFromRow(a)-productPlatformRankFromRow(b)||String(a.product||"").localeCompare(String(b.product||""),"id",{numeric:true,sensitivity:"base"});
}
function durationSortValue(label){
  const text=String(label||"").toLowerCase().normalize("NFKD");
  if(/lifetime|life\s*time|selamanya|permanen|permanent/.test(text))return Number.POSITIVE_INFINITY;
  const match=text.match(/(\d+(?:[.,]\d+)?)\s*(menit|minute|min|mnt|jam|hour|hours|hr|hari|day|days|minggu|week|weeks|bulan|month|months|tahun|year|years|thn|bln|\bj\b|\bh\b)/i);
  if(!match)return null;
  const amount=Number(match[1].replace(",","."));
  const unit=match[2].toLowerCase();
  const factor=/^(menit|minute|min|mnt)$/.test(unit)?1:
    /^(jam|hour|hours|hr|j)$/.test(unit)?60:
    /^(hari|day|days|h)$/.test(unit)?1440:
    /^(minggu|week|weeks)$/.test(unit)?10080:
    /^(bulan|month|months|bln)$/.test(unit)?43200:
    /^(tahun|year|years|thn)$/.test(unit)?525600:null;
  return factor===null?null:amount*factor;
}
function compareProductVariants(a,b){
  const av=durationSortValue(a.variant),bv=durationSortValue(b.variant);
  if(av!==null&&bv!==null&&av!==bv)return av-bv;
  if(av!==null&&bv===null)return -1;
  if(av===null&&bv!==null)return 1;
  return String(a.variant||"").localeCompare(String(b.variant||""),"id",{numeric:true,sensitivity:"base"});
}
const PRODUCT_COLUMN_DEFAULTS={product:true,platform:true,public:true,reseller:true,supplier:false,stock:true,recommended:true,operational:true,visibility:true,actions:true};
function productColumnSettings(){
  try{return {...PRODUCT_COLUMN_DEFAULTS,...JSON.parse(localStorage.getItem("dukun-admin-product-columns")||"{}")};}
  catch{return {...PRODUCT_COLUMN_DEFAULTS};}
}
function applyProductColumnSettings(){
  const settings=productColumnSettings();
  document.querySelectorAll("[data-product-column-toggle]").forEach(input=>{input.checked=settings[input.dataset.productColumnToggle]!==false;});
  document.querySelectorAll(".admin-products-table [data-product-col]").forEach(cell=>{
    cell.hidden=settings[cell.dataset.productCol]===false;
  });
}

function populateProductGameSelect(){
 const s=$("detailGame");if(!s)return;const current=s.value;
 s.innerHTML=storeGames.filter(g=>g.is_active).map(g=>'<option value="'+esc(g.name)+'">'+esc(g.name)+'</option>').join("");
 if(current&&[...s.options].some(o=>o.value===current))s.value=current;else if(s.options.length)s.selectedIndex=0;
}
function renderProductGameTabs(){
 const w=$("productGameTabs");if(!w)return;
 if(activeProductGame!=="all"&&!storeGames.some(g=>g.name.toLowerCase()===activeProductGame))activeProductGame="all";
 w.innerHTML='<button class="btn '+(activeProductGame==="all"?"admin-primary active":"btn-outline")+'" type="button" data-product-game="all">Semua Produk</button>'+storeGames.map(g=>'<button class="btn '+(activeProductGame===g.name.toLowerCase()?"admin-primary active":"btn-outline")+'" type="button" data-product-game="'+esc(g.name.toLowerCase())+'">'+esc(g.name)+'</button>').join("");
}
function renderGameMaster(){
 const body=$("gameMasterBody");if(!body)return;
 body.innerHTML=storeGames.length?storeGames.map(g=>'<tr><td><strong>'+esc(g.name)+'</strong></td><td>'+esc(g.sort_order)+'</td><td>'+badge(g.is_active?"active":"inactive")+'</td><td><div class="admin-actions"><button type="button" data-game-edit="'+esc(g.id)+'">Edit</button><button type="button" data-game-toggle="'+esc(g.id)+'">'+(g.is_active?"Nonaktifkan":"Aktifkan")+'</button><button type="button" class="admin-danger" data-game-delete="'+esc(g.id)+'">Hapus</button></div></td></tr>').join(""):'<tr><td colspan="4" class="admin-empty">Belum ada game.</td></tr>';
}
async function saveGameMaster(e){
 e.preventDefault();const id=$("gameMasterId").value||null,name=$("gameMasterName").value.trim(),sort=Number($("gameMasterSort").value||0);
 if(name.length<2||name.length>60){notice("Nama game harus 2–60 karakter.","error");return;}
 if(!Number.isInteger(sort)){notice("Urutan harus bilangan bulat.","error");return;}
 const b=$("saveGameMaster");b.disabled=true;
 try{const payload={name,sort_order:sort,updated_at:new Date().toISOString()};let r;if(id){const existing=storeGames.find(g=>g.id===id);r=await rpc("admin_update_store_game",{p_game_id:id,p_name:name,p_sort_order:sort,p_is_active:existing?.is_active??true});}else{r=await db.from("store_games").insert(payload);if(r.error)throw r.error;}
 $("gameMasterForm").reset();$("gameMasterId").value="";$("gameMasterSort").value=String((storeGames.length+1)*10);$("gameMasterEditorTitle").textContent="Tambah Nama Game";$("saveGameMaster").textContent="Tambah game";
 await loadAll();notice("Master game disimpan. Katalog dan filter ikut diperbarui.","success");
 }catch(err){notice("Gagal menyimpan game: "+err.message,"error");}finally{b.disabled=false;}
}
async function handleGameMasterAction(event){
 const b=event.target.closest("button");if(!b)return;const id=b.dataset.gameEdit||b.dataset.gameToggle||b.dataset.gameDelete;
 const g=storeGames.find(x=>x.id===id);if(!g)return;
 if(b.dataset.gameEdit){$("gameMasterId").value=g.id;$("gameMasterName").value=g.name;$("gameMasterSort").value=g.sort_order;$("gameMasterEditorTitle").textContent="Edit Nama Game";$("saveGameMaster").textContent="Simpan perubahan";$("gameMasterName").focus();return;}
 const used=products.some(p=>String(productGames.get(p.product)||"").trim().toLowerCase()===g.name.toLowerCase());
 if(b.dataset.gameToggle){
  if(g.is_active&&used){notice("Game masih dipakai produk. Pindahkan produk ke game lain sebelum menonaktifkan.","error");return;}
  try{const r=await db.from("store_games").update({is_active:!g.is_active,updated_at:new Date().toISOString()}).eq("id",g.id);if(r.error)throw r.error;await loadAll();notice("Status game diperbarui.","success");}catch(err){notice("Gagal mengubah status game: "+err.message,"error");}return;
 }
 if(b.dataset.gameDelete){
  if(used){notice("Game tidak dapat dihapus karena masih digunakan produk. Pindahkan produk terlebih dahulu.","error");return;}
  if(!confirm("Hapus game "+g.name+" secara permanen?"))return;
  try{const r=await db.from("store_games").delete().eq("id",g.id);if(r.error)throw r.error;await loadAll();notice("Game berhasil dihapus.","success");}catch(err){notice("Gagal menghapus game: "+err.message,"error");}
 }
}
function renderProducts(){
  const q=$("productSearch").value.trim().toLowerCase(),v=$("productVisibility").value,platform=$("productPlatformFilter")?.value||"";
  const list=products.filter(p=>(activeProductGame==="all"||String(productGames.get(p.product)||"Free Fire").toLowerCase()===activeProductGame)&&(p.product+" "+p.variant).toLowerCase().includes(q)&&(v==="active"?p.is_active:v==="hidden"?!p.is_active:true)&&(!platform||productPlatformLabel(p)===platform)).sort((a,b)=>String(a.product||"").localeCompare(String(b.product||""),"id",{numeric:true,sensitivity:"base"})||compareProductVariants(a,b));
  const summary=$("productPlatformSummary");
  if(summary){
    const labels=["Android","iOS","Android & iOS","Root Android","Root iOS","Root Android & iOS","PC/Laptop"];
    summary.textContent=list.length+" varian ditampilkan dari "+products.length+" varian total · "+labels.map(label=>label+": "+list.filter(p=>productPlatformLabel(p)===label).length).join(" · ");
  }
  $("productsBody").innerHTML=list.length?list.map(p=>{
    const operational=productOperationalStatuses.get(p.product)||"unknown";
    const isMaintenance=operational==="offline";
    const operationalBadge=isMaintenance?'<span class="admin-badge pending">Maintenance</span>':operational==="online"?'<span class="admin-badge active">Normal</span>':'<span class="admin-badge">Belum diatur</span>';
    return '<tr><td data-product-col="product" class="admin-product-name"><strong>'+esc(p.product)+'</strong><small>'+esc(p.variant)+'</small></td><td data-product-col="platform"><span class="admin-platform-tag">'+esc(productPlatformLabel(p))+'</span></td><td data-product-col="public" class="admin-price-cell">'+priceLabel(p.public_price)+'</td><td data-product-col="reseller" class="admin-price-cell">'+priceLabel(p.reseller_price)+'</td><td data-product-col="supplier" class="admin-price-cell">'+priceLabel(p.supplier_price)+'</td><td data-product-col="stock">'+badge(p.in_stock?"active":"inactive")+'</td><td data-product-col="recommended">'+(p.is_recommended?'<span class="admin-badge verified">Rekomendasi</span>':'<span class="admin-muted">—</span>')+'</td><td data-product-col="operational">'+operationalBadge+'</td><td data-product-col="visibility">'+badge(p.is_active?"active":"inactive")+'</td><td data-product-col="actions"><div class="admin-actions"><button data-edit="'+esc(p.id)+'">Edit</button><button data-maintenance="'+esc(p.id)+'">'+(isMaintenance?"Aktifkan kembali":"Maintenance")+'</button><button data-archive-product="'+esc(p.product)+'" class="admin-danger">'+(p.is_active?"Arsipkan produk":"Pulihkan produk")+'</button><button data-delete-product="'+esc(p.product)+'" class="admin-danger">Hapus permanen</button></div></td></tr>';
  }).join(""):'<tr><td colspan="10" class="admin-empty">Produk tidak ditemukan pada filter ini.</td></tr>';
  $("productsBody").querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editProduct(b.dataset.edit)));
  $("productsBody").querySelectorAll("[data-maintenance]").forEach(b=>b.addEventListener("click",()=>toggleProductMaintenance(b.dataset.maintenance)));
  $("productsBody").querySelectorAll("[data-archive-product]").forEach(b=>b.addEventListener("click",()=>archiveProduct(b.dataset.archiveProduct)));
  $("productsBody").querySelectorAll("[data-delete-product]").forEach(b=>b.addEventListener("click",()=>deleteProductPermanently(b.dataset.deleteProduct)));
  applyProductColumnSettings();
}
async function archiveProduct(productName){
  const variants=products.filter(p=>p.product===productName);
  if(!variants.length)return;
  const currentlyActive=variants.some(p=>p.is_active);
  const nextActive=!currentlyActive;
  const action=nextActive?"memulihkan":"mengarsipkan";
  const detail=nextActive?"akan ditampilkan kembali di katalog":"akan disembunyikan dari katalog beserta seluruh variannya";
  if(!confirm("Yakin "+action+" produk "+productName+"? Seluruh "+variants.length+" varian "+detail+". Riwayat transaksi lama tetap disimpan."))return;
  try{
    const {error}=await db.from("store_products").update({is_active:nextActive}).eq("product",productName);
    if(error)throw error;
    await loadAll();
    showTab("products");
    notice("Produk "+productName+" berhasil "+(nextActive?"dipulihkan ke":"diarsipkan dari")+" katalog. Riwayat transaksi tidak dihapus.","success");
  }catch(e){notice("Gagal mengubah arsip produk: "+e.message,"error");}
}

async function deleteProductPermanently(productName){
  const variants=products.filter(p=>p.product===productName);
  if(!variants.length)return;
  const typed=prompt(
    "PENGHAPUSAN PERMANEN\n\nProduk: "+productName+
    "\nJumlah varian: "+variants.length+
    "\n\nYang dihapus: seluruh varian, harga, deskripsi, platform, status, URL file, instruksi, persyaratan, garansi, dan informasi tambahan.\n\nRiwayat pesanan/transaksi lama tetap disimpan.\n\nKetik HAPUS untuk melanjutkan:"
  );
  if(typed===null)return;
  if(typed.trim().toUpperCase()!=="HAPUS"){
    notice("Kata konfirmasi tidak sesuai. Penghapusan dibatalkan.","error");
    return;
  }
  if(!confirm("Konfirmasi terakhir: hapus permanen "+productName+" beserta "+variants.length+" variannya? Tindakan ini tidak dapat dibatalkan."))return;
  try{
    const result=await rpc("admin_delete_store_product",{p_product:productName});
    await loadAll();
    resetProductForm();
    showTab("products");
    notice("Produk "+productName+" berhasil dihapus permanen. "+(result?.deleted_variants??variants.length)+" varian dan konten detail dihapus; riwayat transaksi lama tetap tersimpan.","success");
  }catch(e){
    notice("Gagal menghapus produk: "+e.message,"error");
  }
}

async function loadProductDetailsIntoForm(productName){
  const {data,error}=await db.from("store_product_details")
    .select("product,game,platform,operational_status,file_url,description,instructions,requirements,warranty,additional_info")
    .eq("product",productName).maybeSingle();
  if(error)throw error;
  const d=data||{};
  populateProductGameSelect();$("detailGame").value=d.game||storeGames[0]?.name||"Free Fire";$("detailPlatform").value=d.platform==="Root"?"Root Android":(d.platform||"");
  $("detailOperationalStatus").value=d.operational_status||"unknown";
  $("detailFileUrl").value=d.file_url||"";
  $("detailDescription").value=d.description||"";
  $("detailInstructions").value=d.instructions||"";
  $("detailRequirements").value=d.requirements||"";
  $("detailWarranty").value=d.warranty||"";
  $("detailAdditional").value=d.additional_info||"";
  $("productEditorTitle").textContent="Edit Produk: "+productName;
  $("productDetailNotice").textContent=data?"Konten detail produk berhasil dimuat.":"Detail belum tersedia; status awal akan Unknown dan link kosong.";
}
async function initializeExistingProductDetails(){
  const names=[...new Set(products.map(p=>(p.product||"").trim()).filter(Boolean))];
  if(!names.length){notice("Belum ada produk yang dapat diproses.","error");return;}
  if(!confirm("Siapkan detail untuk "+names.length+" produk yang sudah terdaftar? Semua status operasional akan menjadi Unknown dan semua link file dikosongkan. Deskripsi, instruksi, garansi, dan informasi detail yang sudah ada akan dipertahankan."))return;
  const button=$("initializeProductDetails");button.disabled=true;
  try{
    const {data:existing,error:readError}=await db.from("store_product_details")
      .select("product,platform,operational_status,file_url,description,instructions,requirements,warranty,additional_info");
    if(readError)throw readError;
    const byName=new Map((existing||[]).map(d=>[d.product,d]));
    const rows=names.map(product=>{
      const old=byName.get(product)||{};
      return {
        product,
        platform:old.platform||"",
        operational_status:"unknown",
        file_url:null,
        description:old.description||"",
        instructions:old.instructions||"",
        requirements:old.requirements||"",
        warranty:old.warranty||"",
        additional_info:old.additional_info||""
      };
    });
    const {error}=await db.from("store_product_details").upsert(rows,{onConflict:"product"});
    if(error)throw error;
    notice("Berhasil menyiapkan "+rows.length+" produk. Status semuanya Unknown, link kosong, dan konten detail lama dipertahankan.","success");
  }catch(error){
    notice("Gagal menyiapkan detail produk: "+error.message+". Pastikan tabel store_product_details dan izin admin sudah aktif.","error");
  }finally{button.disabled=false;}
}

function getAutoProductTemplate(productName){
  const name=String(productName||"").toLowerCase();
  const hasIOS=/\bios\b|iphone|ipad/.test(name);
  const hasAndroid=/android|apk|\bmod\b|cheat/.test(name);
  const hasRoot=/\broot\b|rooted|root access/.test(name);
  if(hasRoot){
    return {
      platform:"Root Android",
      description:"Produk ini memerlukan perangkat Android yang sudah memiliki akses root. Pastikan tipe perangkat dan versi Android kompatibel sebelum membeli.",
      instructions:"1. Pastikan perangkat Android sudah memiliki akses root.\n2. Periksa persyaratan dan kompatibilitas produk.\n3. Pilih varian yang sesuai.\n4. Selesaikan pembayaran dan ikuti petunjuk instalasi dari admin.",
      requirements:"Perangkat Android dengan akses root aktif. Kompatibilitas dapat berbeda menurut merek, model, versi Android, dan metode root."
    };
  }
  if(hasIOS&&hasAndroid){
    return {
      platform:"Android & iOS",
      description:"📦 Mod ini dapat digunakan di perangkat iOS & Android dengan cara penggunaan yang sama\n\n🍏 iOS:\n🛠️ Pemasangan menggunakan Safari\n🚫 No jailbreak & reset\n✅ Support all iOS\n❌ No Gbox\n\n🤖 Android:\n🛠️ Pemasangan menggunakan Chrome\n🚫 No Android root\n✅ Support all Android",
      instructions:"1. Pilih durasi produk\n2. Pilih metode pembayaran\n3. Bayar sesuai harga\n4. Salin kode yang tertera setelah bayar\n5. Klik cara pasang di atas untuk mendapatkan file & panduan.",
      requirements:"iOS: mendukung perangkat iOS, tanpa jailbreak dan reset, tidak menggunakan Gbox. Android: mendukung Android, tanpa root.",
    };
  }
  if(hasIOS&&!hasAndroid){
    return {
      platform:"iOS",
      description:"🛠️ Pemasangan wajib menggunakan Gbox/Esign\n🚫 No iPhone bypass\n✅ Support all iOS",
      instructions:"1. Pilih durasi produk\n2. Pilih metode pembayaran\n3. Bayar sesuai harga\n4. Salin kode yang tertera setelah bayar\n5. Hubungi admin untuk mendapatkan file & cara pasang.",
      requirements:"Perangkat iOS. Pemasangan wajib menggunakan Gbox atau Esign. Tidak mendukung iPhone bypass.",
    };
  }
  return {
    platform:"Android",
    description:"🛠️ Pemasangan menggunakan ZArchiver/MT Manager\n🚫 No Android root\n✅ Support Android 11+",
    instructions:"1. Pilih durasi produk\n2. Pilih metode pembayaran\n3. Bayar sesuai harga\n4. Salin kode yang tertera setelah bayar\n5. Klik cara pasang di atas untuk mendapatkan link + tutorial download.",
    requirements:"Android 11 atau lebih baru. Tidak memerlukan akses root. Pemasangan menggunakan ZArchiver atau MT Manager.",
  };
}
async function autoFillProductContent(){
  const names=[...new Set(products.map(p=>(p.product||"").trim()).filter(Boolean))];
  if(!names.length){notice("Belum ada produk yang dapat diisi.","error");return;}
  const preview=names.slice(0,8).join(", ")+(names.length>8?" dan seterusnya":"");
  if(!confirm("Isi otomatis deskripsi, platform, persyaratan, dan cara top up untuk "+names.length+" nama produk? Klasifikasi iOS/Android dilakukan dari nama produk. Status operasional, URL file, garansi, dan informasi tambahan yang sudah ada tidak diubah.\n\nProduk: "+preview))return;
  const button=$("autoFillProductContent");button.disabled=true;
  try{
    const {data:existing,error:readError}=await db.from("store_product_details")
      .select("product,platform,operational_status,file_url,description,instructions,requirements,warranty,additional_info");
    if(readError)throw readError;
    const byName=new Map((existing||[]).map(d=>[d.product,d]));
    const rows=names.map(product=>{
      const old=byName.get(product)||{};
      const t=getAutoProductTemplate(product);
      return {
        product,
        platform:t.platform,
        operational_status:old.operational_status||"unknown",
        file_url:old.file_url||null,
        description:t.description,
        instructions:t.instructions,
        requirements:t.requirements,
        warranty:old.warranty||"",
        additional_info:old.additional_info||""
      };
    });
    const {error}=await db.from("store_product_details").upsert(rows,{onConflict:"product"});
    if(error)throw error;
    notice("Konten otomatis berhasil diisi untuk "+rows.length+" produk. Periksa klasifikasi platform dan lengkapi URL file serta garansi dari admin.","success");
    const first=names[0];if(first)await loadProductDetailsIntoForm(first);
  }catch(error){
    notice("Gagal mengisi konten otomatis: "+error.message+". Pastikan login admin dan izin tabel detail aktif.","error");
  }finally{button.disabled=false;}
}

async function editProduct(id){
  const p=products.find(x=>x.id===id);if(!p)return;
  $("productId").value=p.id;$("productName").value=p.product;$("productVariant").value=p.variant;
  $("productPublic").value=p.public_price??"";$("productReseller").value=p.reseller_price??"";$("productSupplier").value=p.supplier_price??"";
  $("productSort").value=p.sort_order??0;$("productStock").checked=p.in_stock;$("productActive").checked=p.is_active;$("productRecommended").checked=!!p.is_recommended;
  $("productName").focus();try{await loadProductDetailsIntoForm(p.product);}catch(e){notice("Gagal memuat detail produk: "+e.message,"error");return;}window.scrollTo({top:0,behavior:"smooth"});
}
function resetProductForm(){$("productForm").reset();$("productId").value="";$("productSort").value=0;$("productStock").checked=true;$("productActive").checked=true;$("productRecommended").checked=false;$("productSupplier").value="";populateProductGameSelect();$("detailGame").value=storeGames[0]?.name||"Free Fire";$("detailPlatform").value="";$("detailOperationalStatus").value="unknown";$("detailFileUrl").value="";$("detailDescription").value="";$("detailInstructions").value="";$("detailRequirements").value="";$("detailWarranty").value="";$("detailAdditional").value="";$("productEditorTitle").textContent="Tambah Produk";$("productDetailNotice").textContent="Form siap untuk produk baru.";}
async function saveProduct(e){
  e.preventDefault();const id=$("productId").value||null;
  const val=id=>$(id).value.trim();
  const parsePrice=id=>val(id)===""?null:Number(val(id));
  const pub=parsePrice("productPublic"),res=parsePrice("productReseller");
  if((pub!==null&&(!Number.isFinite(pub)||pub<0))||(res!==null&&(!Number.isFinite(res)||res<0))){notice("Harga harus berupa angka nol atau lebih.","error");return;}
  const b=e.submitter;b.disabled=true;
  try{
    const productName=val("productName");
    const savedProductId=await rpc("admin_save_product",{p_id:id,p_product:productName,p_variant:val("productVariant"),p_public_price:pub,p_reseller_price:res,p_in_stock:$("productStock").checked,p_is_active:$("productActive").checked,p_sort_order:Number(val("productSort")||0)});
    const recommendationUpdate=await db.from("store_products").update({is_recommended:$("productRecommended").checked}).eq("id",savedProductId);
    if(recommendationUpdate.error)throw recommendationUpdate.error;
    const supplierCost=val("productSupplier")===""?null:Number(val("productSupplier"));
    if(supplierCost!==null&&(!Number.isSafeInteger(supplierCost)||supplierCost<0))throw new Error("Modal supplier harus berupa angka bulat nol atau lebih.");
    const supplierDataUpdate=await db.from("store_product_supplier_data").upsert({
      store_product_id:savedProductId,supplier_code:"PANZZ",supplier_price:supplierCost,updated_at:new Date().toISOString()
    },{onConflict:"store_product_id"});
    if(supplierDataUpdate.error)throw supplierDataUpdate.error;
    const rawUrl=$("detailFileUrl").value.trim();let fileUrl=null;
    if(rawUrl){try{const u=new URL(rawUrl);if(!["https:","http:"].includes(u.protocol))throw new Error();fileUrl=u.href;}catch{throw new Error("URL file harus menggunakan http atau https.");}}
    await rpc("admin_save_product_details",{p_product:productName,p_platform:$("detailPlatform").value.trim(),p_operational_status:$("detailOperationalStatus").value,p_file_url:fileUrl,p_description:$("detailDescription").value.trim(),p_instructions:$("detailInstructions").value.trim(),p_requirements:$("detailRequirements").value.trim(),p_warranty:$("detailWarranty").value.trim(),p_additional_info:$("detailAdditional").value.trim()});
    const gameUpdate=await db.from("store_product_details").update({game:$("detailGame").value}).eq("product",productName);if(gameUpdate.error)throw gameUpdate.error;
    resetProductForm();await loadAll();showTab("products");notice("Produk dan konten detail berhasil disimpan.","success");
  }
  catch(err){notice("Gagal menyimpan produk/konten detail: "+err.message,"error");}
  finally{b.disabled=false;}
}
async function toggleProductMaintenance(id){
  const p=products.find(x=>x.id===id);if(!p)return;
  const current=productOperationalStatuses.get(p.product)||"unknown";
  const next=current==="offline"?"online":"offline";
  const label=next==="offline"?"Maintenance":"Normal";
  if(!confirm("Ubah status operasional "+p.product+" menjadi "+label+"? Perubahan berlaku untuk semua varian produk ini."))return;
  try{
    const {data,error}=await db.from("store_product_details")
      .select("product,platform,operational_status,file_url,description,instructions,requirements,warranty,additional_info")
      .eq("product",p.product).maybeSingle();
    if(error)throw error;
    const d=data||{};
    await rpc("admin_save_product_details",{
      p_product:p.product,p_platform:d.platform||"",p_operational_status:next,p_file_url:d.file_url||null,
      p_description:d.description||"",p_instructions:d.instructions||"",p_requirements:d.requirements||"",
      p_warranty:d.warranty||"",p_additional_info:d.additional_info||""
    });
    await loadAll();
    showTab("products");
    notice("Status "+p.product+" berhasil diubah menjadi "+label+". "+(next==="offline"?"Pembelian publik dan reseller diblokir.":"Produk dapat dibeli kembali jika stok dan visibilitas aktif."),"success");
  }catch(e){notice("Gagal mengubah status operasional: "+e.message,"error");}
}
async function toggleProduct(id){
  const p=products.find(x=>x.id===id);if(!p)return;
  const active=!p.is_active;if(!confirm((active?"Tampilkan":"Sembunyikan")+" "+p.product+" — "+p.variant+"?"))return;
  try{await rpc("admin_save_product",{p_id:id,p_product:p.product,p_variant:p.variant,p_public_price:p.public_price,p_reseller_price:p.reseller_price,p_in_stock:p.in_stock,p_is_active:active,p_sort_order:p.sort_order});await loadAll();notice("Visibilitas produk diperbarui.","success");}
  catch(e){notice("Gagal mengubah produk: "+e.message,"error");}
}

function renderSales(){
 const labels={pending:"Menunggu",paid:"Dibayar",fulfilled:"Selesai",cancelled:"Dibatalkan"};
 $("salesBody").innerHTML=sales.length?sales.map(s=>{
  const actions=s.status==="cancelled"?"":'<div class="admin-actions">'+["pending","paid","fulfilled","cancelled"].filter(x=>x!==s.status).map(x=>'<button data-sale-status="'+x+'" data-id="'+esc(s.id)+'">'+labels[x]+'</button>').join("")+'</div>';
  return '<tr><td><strong>'+esc(s.customer_name)+'</strong><small>'+esc(s.customer_contact||"-")+'</small></td><td>'+esc(s.product)+'<small>'+esc(s.variant)+'</small></td><td>'+esc(s.quantity)+'</td><td>'+money(s.unit_price*s.quantity)+'</td><td>'+money(s.cost_price*s.quantity)+'</td><td>'+badge(s.status)+'</td><td>'+esc(date(s.created_at))+actions+'</td></tr>';
 }).join(""):'<tr><td colspan="7" class="admin-empty">Belum ada penjualan.</td></tr>';
 $("salesBody").querySelectorAll("[data-sale-status]").forEach(b=>b.addEventListener("click",async()=>{
  if(!confirm("Ubah status transaksi ini menjadi "+labels[b.dataset.saleStatus]+"?"))return;
  try{await rpc("admin_update_sale_status",{p_sale_id:b.dataset.id,p_status:b.dataset.saleStatus,p_notes:null});await loadAll();notice("Status penjualan diperbarui.","success");}
  catch(e){notice("Gagal mengubah status: "+e.message,"error");}
 }));
}
async function runPanzzOrder(orderCode,action="fulfill",button=null){
 if(button)panzzAutoBlocked.delete(orderCode);
 if(button){button.disabled=true;button.textContent="Mengirim...";}
 try{
  const {data,error}=await db.auth.getSession();
  if(error||!data.session?.access_token)throw new Error("Sesi admin berakhir. Login ulang.");
  const response=await fetch("api/panzz.php",{method:"POST",headers:{"Authorization":"Bearer "+data.session.access_token,"X-Supabase-Key":SUPABASE_PUBLISHABLE_KEY,"Content-Type":"application/json"},body:JSON.stringify({action,order_code:orderCode}),cache:"no-store"});
  const result=await response.json().catch(()=>({ok:false,message:"Respons server bukan JSON."}));
  if(!response.ok||!result.ok){
   const code=result.supplier_code?" [kode: "+result.supplier_code+"]":"";
   const http=result.supplier_status?" [HTTP "+result.supplier_status+"]":"";
   throw new Error((result.message||"Pemrosesan PANZZ gagal.")+code+http);
  }
  notice(result.message||"Status PANZZ diperbarui.",result.status==="completed"?"success":"");
  await loadAll();
 }catch(e){panzzAutoBlocked.add(orderCode);notice("PANZZ "+orderCode+": "+(e.message||"Gagal memproses pesanan."),"error");}
 finally{if(button){button.disabled=false;button.textContent="Proses / Cek PANZZ";}}
}
function renderStoreOrders(){
 const labels={pending_payment:"Menunggu pembayaran",pending_verification:"Menunggu verifikasi",processing:"Diproses",completed:"Selesai",cancelled:"Dibatalkan"};
 const next={pending_payment:["pending_verification","cancelled"],pending_verification:["processing","cancelled"],processing:["cancelled"],completed:[],cancelled:[]};
 const panzzMapping=o=>products.find(p=>p.product===o.product&&p.variant===o.variant&&String(p.supplier_code||"").toUpperCase()==="PANZZ");
 const isPanzzMapped=o=>!!panzzMapping(o);
 const isPanzzReady=o=>{const p=panzzMapping(o);return !!p&&/^\d+$/.test(String(p.supplier_variant_id||""))&&Number(p.supplier_stock)>0&&["active","available","online"].includes(String(p.supplier_status||"").toLowerCase());};
 $("storeOrdersBody").innerHTML=storeOrders.length?storeOrders.map(o=>{
  const actions=(next[o.status]||[]).map(s=>'<button data-order-status="'+s+'" data-id="'+esc(o.id)+'">'+labels[s]+'</button>').join("");
  const complete=o.status==="processing"&&!isPanzzReady(o)?'<button data-order-complete data-id="'+esc(o.id)+'">Selesaikan + kirim key manual</button>':"";
  const panzz=o.status==="processing"&&isPanzzReady(o)?'<button data-panzz-fulfill="'+esc(o.order_code)+'">Proses / Cek PANZZ</button>':"";
  const panzzHold=o.status==="processing"&&isPanzzMapped(o)&&!isPanzzReady(o)?'<small>Fulfillment PANZZ ditahan: stok 0/tidak diketahui atau varian nonaktif.</small>':"";
  return '<tr><td><strong>'+esc(o.order_code)+'</strong><small>'+esc(date(o.created_at))+'</small></td><td><strong>'+esc(o.customer_name)+'</strong><small>'+esc(o.customer_phone)+'</small></td><td>'+esc(o.product)+'<small>'+esc(o.variant)+'</small><small>Detail: '+esc(o.account_detail||"-")+'</small></td><td>'+money(Number(o.unit_price)*Number(o.quantity))+'<small>'+esc(o.payment_method)+'</small></td><td>'+badge(o.status)+panzzHold+'</td><td><div class="admin-actions">'+actions+panzz+complete+'</div></td></tr>';
 }).join(""):'<tr><td colspan="6" class="admin-empty">Belum ada pesanan yang dibuat melalui toko.</td></tr>';
 $("storeOrdersBody").querySelectorAll("[data-order-status]").forEach(b=>b.addEventListener("click",async()=>{
  const label=labels[b.dataset.orderStatus];
  if(!confirm("Ubah "+b.dataset.id+" menjadi "+label+"?"))return;
  const note=prompt("Catatan admin (opsional):")||null;
  try{await rpc("admin_update_store_order",{p_order_id:b.dataset.id,p_status:b.dataset.orderStatus,p_admin_note:note});await loadAll();notice("Status pesanan diperbarui menjadi "+label+".","success");}
  catch(e){notice("Gagal memperbarui status: "+e.message,"error");}
 }));
 $("storeOrdersBody").querySelectorAll("[data-panzz-fulfill]").forEach(b=>b.addEventListener("click",()=>runPanzzOrder(b.dataset.panzzFulfill,"fulfill",b)));
 $("storeOrdersBody").querySelectorAll("[data-order-complete]").forEach(b=>b.addEventListener("click",async()=>{
  if(!confirm("Ambil key tersedia secara otomatis untuk produk dan varian pesanan ini, lalu kirim ke pelanggan? Key akan ditandai terpakai dan tidak bisa digunakan ulang."))return;
  const note=prompt("Catatan admin (opsional):")||null;
  b.disabled=true;
  try{await rpc("admin_complete_store_order_from_keys",{p_order_id:b.dataset.id,p_admin_note:note});await loadAll();notice("Key berhasil dialokasikan. Pesanan selesai dan key dapat dilihat pelanggan melalui Lacak Pesanan.","success");}
  catch(e){notice("Gagal mengirim key: "+e.message+" Pesanan tetap belum selesai dan key tidak dialokasikan jika stok kurang.","error");b.disabled=false;}
 }));
 // Automatically submit/poll ready PANZZ orders while the admin dashboard is open.
 storeOrders.filter(o=>o.status==="processing"&&isPanzzReady(o)).forEach(o=>{
  if(!panzzAutoStarted.has(o.order_code)&&!panzzAutoBlocked.has(o.order_code)){panzzAutoStarted.add(o.order_code);void runPanzzOrder(o.order_code,"fulfill").finally(()=>panzzAutoStarted.delete(o.order_code));}
 });
}
function populateCheatKeyProducts(){
 const select=$("cheatKeyProduct");if(!select)return;
 const current=select.value;
 const names=[...new Set(products.map(p=>String(p.product||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"id"));
 select.innerHTML='<option value="">Pilih produk</option>'+names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join("");
 if(names.includes(current))select.value=current;
 populateCheatKeyVariants();
}
function populateCheatKeyVariants(){
 const product=$("cheatKeyProduct")?.value||"",select=$("cheatKeyVariant");if(!select)return;
 const current=select.value;
 const variants=[...new Set(products.filter(p=>p.product===product).map(p=>String(p.variant||"").trim()).filter(Boolean))];
 select.innerHTML='<option value="">Pilih varian</option>'+variants.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join("");
 if(variants.includes(current))select.value=current;
}
async function saveCheatKeys(event){
 event.preventDefault();
 const product=$("cheatKeyProduct").value,variant=$("cheatKeyVariant").value;
 const keys=$("cheatKeyValues").value.split(/\r?\n/).map(x=>x.trim()).filter(Boolean);
 if(!product||!variant){notice("Pilih produk dan varian key.","error");return;}
 if(!keys.length){notice("Masukkan minimal satu key.","error");return;}
 if(keys.some(k=>k.length<3||k.length>500)){notice("Setiap key harus 3 sampai 500 karakter.","error");return;}
 if(keys.length>1000){notice("Maksimal 1.000 key per proses.","error");return;}
 const button=$("saveCheatKeys");button.disabled=true;
 try{
  const inserted=await rpc("admin_add_cheat_keys",{p_product:product,p_variant:variant,p_keys:keys});
  $("cheatKeyValues").value="";
  await loadAll();
  notice(inserted+" key baru disimpan. "+(keys.length-inserted)+" duplikat atau baris tidak valid dilewati.","success");
 }catch(e){notice("Gagal menyimpan key: "+e.message,"error");}
 finally{button.disabled=false;}
}
function renderCheatKeys(){
 const body=$("cheatKeysBody");if(!body)return;
 const q=($("cheatKeySearch")?.value||"").trim().toLowerCase(),status=$("cheatKeyStatusFilter")?.value||"";
 const list=cheatKeys.filter(k=>(!status||k.status===status)&&[k.product,k.variant,k.key_value].join(" ").toLowerCase().includes(q));
 const counts={available:cheatKeys.filter(k=>k.status==="available").length,used:cheatKeys.filter(k=>k.status==="used").length,inactive:cheatKeys.filter(k=>k.status==="inactive").length};
 $("cheatKeyAvailable").textContent=counts.available.toLocaleString("id-ID");
 $("cheatKeyUsed").textContent=counts.used.toLocaleString("id-ID");
 $("cheatKeyInactive").textContent=counts.inactive.toLocaleString("id-ID");
 const labels={available:"Tersedia",used:"Terpakai",inactive:"Nonaktif"};
 body.innerHTML=list.length?list.map(k=>'<tr><td>'+esc(k.product)+'</td><td>'+esc(k.variant)+'</td><td><code>'+esc(k.key_value)+'</code></td><td>'+badge(k.status==="available"?"active":k.status==="used"?"completed":"inactive")+'<small>'+labels[k.status]+'</small></td><td>'+esc(k.assigned_order_id||"-")+'</td><td>'+esc(date(k.created_at))+'</td><td>'+(k.status==="used"?"—":'<button type="button" class="admin-danger" data-delete-cheat-key="'+esc(k.id)+'">Hapus</button>')+'</td></tr>').join(""):'<tr><td colspan="7" class="admin-empty">Key tidak ditemukan.</td></tr>';
 body.querySelectorAll("[data-delete-cheat-key]").forEach(b=>b.addEventListener("click",async()=>{
  if(!confirm("Hapus key yang belum digunakan ini?"))return;
  b.disabled=true;
  try{await rpc("admin_delete_cheat_key",{p_key_id:b.dataset.deleteCheatKey});await loadAll();notice("Key berhasil dihapus.","success");}
  catch(e){notice("Gagal menghapus key: "+e.message,"error");b.disabled=false;}
 }));
}
function updateSupplierPricePreview(){
  const base=Math.max(0,Number($("supplierPriceBase")?.value||0));
  const enteredMarkup=Math.max(0,Number($("supplierResellerMarkup")?.value||2000));
  const markup=Math.max(2000,enteredMarkup);
  const multiplier=1.5;
  const step=1000;
  const reseller=Math.ceil((base+markup)/step)*step;
  const general=Math.ceil((reseller*multiplier)/step)*step;
  if($("supplierResellerMarkup")&&enteredMarkup<2000)$("supplierResellerMarkup").value=2000;
  if($("supplierResellerPreview"))$("supplierResellerPreview").textContent=money(reseller);
  if($("supplierPublicPreview"))$("supplierPublicPreview").textContent=money(general);
}
function resetSupplierPricePreview(){
  $("supplierPriceBase").value=1100;$("supplierResellerMarkup").value=2000;
  $("supplierPublicMultiplier").value=1.5;$("supplierRounding").value=1000;
  updateSupplierPricePreview();
}

function normalizePanzzCatalog(items){
  const rows=[];
  for(const p of items){
    const productId=p.id??p.product_id??p.productId??null;
    const product=String(p.name??p.product??p.title??"").trim();
    if(!product)continue;
    const variants=Array.isArray(p.variants)&&p.variants.length?p.variants:[{
      id:p.variant_id??p.variantId??productId,
      name:p.variant??p.duration??p.name??"Default",
      price:p.price,stock:p.stock,maintenance:p.maintenance,status:p.status
    }];
    for(const v of variants){
      const variant=String(v.name??v.variant??v.duration??v.title??v.id??"Default").trim();
      const rawPrice=v.price??p.price??null;
      const price=rawPrice===null||rawPrice===""?null:Number(String(rawPrice).replace(/[^0-9.-]/g,""));
      const durationMatch=variant.match(/(\d+)\s*(jam|hari|hour|hours|day|days|bulan|month|months|tahun|year|years)\b/i);
      const durationUnit=durationMatch?({jam:"jam",hour:"jam",hours:"jam",hari:"hari",day:"hari",days:"hari",bulan:"bulan",month:"bulan",months:"bulan",tahun:"tahun",year:"tahun",years:"tahun"}[durationMatch[2].toLowerCase()]||null):null;
      rows.push({
        product,variant,
        supplier_product_id:productId===null?null:String(productId),
        supplier_variant_id:String(v.id??v.variant_id??v.variantId??productId??(product+"::"+variant)),
        supplier_product_name:product,
        supplier_variant_name:variant,
        duration_value:durationMatch?Number(durationMatch[1]):null,
        duration_unit:durationUnit,
        duration_label:durationMatch?durationMatch[0]:null,
        raw_product:p,
        raw_variant:v,
        supplier_price:Number.isFinite(price)&&price>=0?Math.round(price):null,
        supplier_stock:v.stock??p.stock??null,
        supplier_status:((v.maintenance===true||p.maintenance===true||String(v.maintenance??p.maintenance??"").toLowerCase()==="true")?"maintenance":String(v.status??p.status??"available"))
      });
    }
  }
  return rows;
}
async function syncPanzzCatalog(items){
  const rows=normalizePanzzCatalog(items);
  if(!rows.length)throw new Error("Tidak ada produk/varian valid yang dapat disimpan.");
  // Simpan metadata katalog PANZZ secara terpisah; tidak menyentuh harga atau pemetaan produk toko.
  const catalogRows=rows.filter(row=>row.supplier_product_id&&row.supplier_variant_id).map(row=>({
    supplier_code:"PANZZ",
    supplier_product_id:row.supplier_product_id,
    supplier_variant_id:row.supplier_variant_id,
    supplier_product_name:row.supplier_product_name,
    supplier_variant_name:row.supplier_variant_name,
    duration_value:row.duration_value,
    duration_unit:row.duration_unit,
    duration_label:row.duration_label,
    raw_product:row.raw_product,
    raw_variant:row.raw_variant,
    synced_at:new Date().toISOString(),
    updated_at:new Date().toISOString()
  }));
  if(catalogRows.length){
    const {error:catalogError}=await db.from("store_supplier_catalog_variants").upsert(catalogRows,{onConflict:"supplier_code,supplier_product_id,supplier_variant_id"});
    if(catalogError)throw new Error("Gagal menyimpan nama/durasi katalog PANZZ: "+catalogError.message);
  }
  const {data:existingSupplier,error:supplierError}=await db.from("store_product_supplier_data").select("*").eq("supplier_code","PANZZ");
  if(supplierError)throw supplierError;
  const {data:existingProducts,error:productsError}=await db.from("store_products").select("id,product,variant,public_price,reseller_price,in_stock,is_active,sort_order,is_recommended");
  if(productsError)throw productsError;
  const supplierKey=(productId,variantId)=>String(productId??"")+"::"+String(variantId??"");
  const supplierByVariant=new Map((existingSupplier||[]).filter(x=>x.supplier_variant_id).map(x=>[supplierKey(x.supplier_product_id,x.supplier_variant_id),x]));
  const productById=new Map((existingProducts||[]).map(x=>[x.id,x]));
  const productByName=new Map((existingProducts||[]).map(x=>[x.product+"\u0000"+x.variant,x]));
  let inserted=0,updated=0;
  for(const row of rows){
    const mappingKey=supplierKey(row.supplier_product_id,row.supplier_variant_id);
    let supplier=supplierByVariant.get(mappingKey);
    let product=supplier?productById.get(supplier.store_product_id):null;
    if(!product)product=productByName.get(row.product+"\u0000"+row.variant)||null;
    if(!product){
      const {data,error}=await db.from("store_products").insert({
        product:row.product,variant:row.variant,public_price:null,reseller_price:null,
        in_stock:false,is_active:false,sort_order:0
      }).select("id,product,variant,public_price,reseller_price,in_stock,is_active,sort_order").single();
      if(error)throw error;
      product=data;productById.set(product.id,product);productByName.set(row.product+"\u0000"+row.variant,product);inserted++;
    }else{
      updated++;
    }
    const payload={
      store_product_id:product.id,supplier_code:"PANZZ",
      supplier_product_id:row.supplier_product_id,supplier_variant_id:row.supplier_variant_id,
      supplier_price:row.supplier_price,supplier_stock:row.supplier_stock===null?null:String(row.supplier_stock),
      supplier_status:row.supplier_status,synced_at:new Date().toISOString(),updated_at:new Date().toISOString()
    };
    const {error}=await db.from("store_product_supplier_data").upsert(payload,{onConflict:"store_product_id"});
    if(error)throw error;
    supplierByVariant.set(mappingKey,payload);
  }
  await loadAll();
  return {total:rows.length,inserted,updated};
}
async function runPanzz(action){
  if(action==="products"&&panzzProductsSyncing)return;
  if(action==="products")panzzProductsSyncing=true;
  const noticeBox=$("panzzNotice"),body=$("panzzProductsBody");
  const buttons=[$("panzzCheck"),$("panzzProducts")].filter(Boolean);
  buttons.forEach(b=>b.disabled=true);
  noticeBox.className="admin-alert";noticeBox.textContent="Menghubungi server PANZZ...";
  try{
    const {data,error}=await db.auth.getSession();
    if(error||!data.session?.access_token)throw new Error("Sesi admin berakhir. Silakan login ulang.");
    const response=await fetch("api/panzz.php?action="+encodeURIComponent(action),{
      method:"GET",headers:{"Authorization":"Bearer "+data.session.access_token,"X-Supabase-Key":SUPABASE_PUBLISHABLE_KEY},cache:"no-store"
    });
    const rawResponse=await response.text();let result;
    try{result=JSON.parse(rawResponse);}catch{
      const contentType=response.headers.get("content-type")||"tidak diketahui";
      const preview=rawResponse.replace(/\s+/g," ").slice(0,160);
      throw new Error("Server mengirim respons bukan JSON (HTTP "+response.status+", "+contentType+"). Awal respons: "+preview);
    }
    if(!response.ok||!result.ok)throw new Error(result.message||"Permintaan PANZZ gagal.");
    if(action==="health"||action==="balance"){
      const d=result.data||{},balance=d.balance??d.data?.balance,tier=d.tier??d.data?.tier??"-",account=d.name??d.data?.name??"Akun PANZZ";
      noticeBox.className="admin-alert success";
      noticeBox.textContent="Koneksi PANZZ berhasil. "+account+" • Tier "+tier+" • Saldo "+(balance!==undefined?money(balance):"respons diterima");
    }else{
      const d=result.data||{},items=Array.isArray(d)?d:(Array.isArray(d.products)?d.products:(Array.isArray(d.data)?d.data:[]));
      if(!items.length){body.innerHTML='<tr><td colspan="5" class="admin-empty">Koneksi berhasil, tetapi daftar produk tidak ditemukan pada format respons. Periksa struktur respons API.</td></tr>';noticeBox.className="admin-alert error";noticeBox.textContent="Tidak ada data katalog yang dikenali. Tidak ada perubahan database.";return;}
      const rows=normalizePanzzCatalog(items);
      body.innerHTML=items.map(p=>{
        const variants=Array.isArray(p.variants)&&p.variants.length?p.variants:[{id:p.variant_id??p.id,name:p.variant??p.duration??"Default",price:p.price,stock:p.stock,maintenance:p.maintenance}];
        return variants.map(v=>'<tr><td><strong>'+esc(p.name||p.product||p.title||"-")+'</strong><small>ID: '+esc(p.id??p.product_id??"-")+'</small></td><td>'+esc(v.name||v.variant||v.duration||v.id||"-")+'<small>Variant ID: '+esc(v.id??v.variant_id??"-")+'</small></td><td>'+priceLabel(v.price??p.price)+'</td><td>'+esc(v.stock??p.stock??"-")+'</td><td>'+esc(v.status??p.status??((v.maintenance===true||p.maintenance===true)?"Maintenance":"Tersedia"))+'</td></tr>').join("");
      }).join("");
      const saved=await syncPanzzCatalog(items);
      noticeBox.className="admin-alert success";
      noticeBox.textContent="Sinkronisasi selesai: "+saved.total+" varian diproses, "+saved.inserted+" produk/varian baru disimpan, "+saved.updated+" pemetaan diperbarui. Harga jual tidak diubah; produk baru tetap tersembunyi sampai kamu mengatur harga dan mengaktifkannya.";
    }
  }catch(e){noticeBox.className="admin-alert error";noticeBox.textContent="Gagal: "+(e.message||"Terjadi kesalahan.");}
  finally{buttons.forEach(b=>b.disabled=false);if(action==="products")panzzProductsSyncing=false;}
}

async function createSale(e){
 e.preventDefault();const val=id=>$(id).value.trim(),q=Number(val("saleQuantity")),price=Number(val("salePrice")),cost=Number(val("saleCost"));
 if(q<1||price<0||cost<0){notice("Jumlah dan harga tidak valid.","error");return;}
 const b=e.submitter;b.disabled=true;
 try{
  await rpc("admin_create_sale",{p_user_id:val("saleUser")||null,p_customer_name:val("saleCustomer"),p_contact:val("saleContact"),p_product:val("saleProduct"),p_variant:val("saleVariant"),p_quantity:q,p_unit_price:price,p_cost_price:cost,p_status:val("saleStatus"),p_method:val("saleMethod"),p_reference:val("saleReference"),p_notes:val("saleNotes")});
  $("saleForm").reset();$("saleQuantity").value=1;$("saleCost").value=0;await loadAll();showTab("sales");notice("Penjualan berhasil dicatat.","success");
 }catch(err){notice("Gagal mencatat penjualan: "+err.message,"error");}finally{b.disabled=false;}
}
function renderPayoutRequests(){
 const labels={pending:"Menunggu",approved:"Disetujui",rejected:"Ditolak"};
 $("requestsBody").innerHTML=payoutRequests.length?payoutRequests.map(r=>{
  const actions=r.status==="pending"?'<div class="admin-actions"><button data-request="approved" data-id="'+esc(r.id)+'">Setujui</button><button class="admin-danger" data-request="rejected" data-id="'+esc(r.id)+'">Tolak</button></div>':r.status==="approved"?'<button data-request-paid="'+esc(r.id)+'">Catat transfer selesai</button>':badge(r.status);
  return '<tr><td><strong>'+esc(r.full_name||"-")+'</strong><small>'+esc(r.email)+'</small></td><td>'+money(r.amount)+'</td><td>'+esc(r.payout_method)+'<small>'+esc(r.payout_account)+'</small></td><td>'+esc(r.notes||"-")+'</td><td>'+badge(r.status)+'<small>'+esc(r.admin_notes||"")+'</small></td><td>'+esc(date(r.created_at))+actions+'</td></tr>';
 }).join(""):'<tr><td colspan="6" class="admin-empty">Belum ada pengajuan.</td></tr>';
 $("requestsBody").querySelectorAll("[data-request-paid]").forEach(b=>b.addEventListener("click",async()=>{
  if(!confirm("Pastikan dana sudah benar-benar ditransfer ke rekening anggota. Lanjutkan?"))return;
  const reference=prompt("Nomor referensi transfer (opsional):")||null;
  const notes=prompt("Catatan transfer (opsional):")||null;
  try{await rpc("admin_complete_payout_request",{p_request_id:b.dataset.requestPaid,p_reference:reference,p_notes:notes});await loadAll();notice("Transfer dicatat dan saldo komisi diperbarui.","success");}
  catch(e){notice("Gagal mencatat transfer: "+e.message,"error");}
 }));
 $("requestsBody").querySelectorAll("[data-request]").forEach(b=>b.addEventListener("click",async()=>{
  if(!confirm((b.dataset.request==="approved"?"Setujui":"Tolak")+" pengajuan ini?"))return;
  const notes=prompt("Catatan admin (opsional):")||null;
  try{await rpc("admin_review_payout_request",{p_request_id:b.dataset.id,p_decision:b.dataset.request,p_notes:notes});await loadAll();notice("Pengajuan pencairan diproses.","success");}
  catch(e){notice("Gagal memproses pengajuan: "+e.message,"error");}
 }));
}



function renderPaymentSettings(s){
  $("paymentAccountNumber").value=s.account_number||"";
  $("paymentAccountName").value=s.account_name||"";
  $("paymentInstructions").value=s.instructions||"Transfer sesuai nominal. Admin akan memeriksa pembayaran sebelum pesanan diproses.";
  $("paymentIsActive").checked=!!s.is_active;
  $("paymentSettingsStatus").textContent=s.is_active?"Tujuan DANA aktif. Informasi rekening akan ditampilkan di halaman pembayaran.":"Tujuan DANA belum aktif. Isi data dan aktifkan setelah siap menerima pembayaran.";
}
async function savePaymentSettings(e){
  e.preventDefault();
  const account=$("paymentAccountNumber").value.trim(),name=$("paymentAccountName").value.trim(),instructions=$("paymentInstructions").value.trim(),active=$("paymentIsActive").checked;
  if(active&&(!account||!name)){notice("Isi nomor DANA dan nama penerima sebelum mengaktifkan pembayaran.","error");return;}
  const b=e.submitter;b.disabled=true;
  try{
    await rpc("admin_save_payment_settings",{p_account_number:account,p_account_name:name,p_instructions:instructions,p_is_active:active});
    $("paymentSettingsStatus").textContent=active?"Pengaturan DANA tersimpan dan aktif.":"Pengaturan tersimpan tetapi pembayaran dinonaktifkan.";
    notice("Pengaturan penerimaan DANA berhasil disimpan di Supabase.","success");
  }catch(err){notice("Gagal menyimpan pengaturan DANA: "+err.message+". Pastikan migration payment-settings-v1.sql sudah dijalankan.","error");}
  finally{b.disabled=false;}
}

function renderWalletDeposits(){
 const labels={pending:"Menunggu",verified:"Terverifikasi",rejected:"Ditolak"};
 $("walletDepositsBody").innerHTML=walletDeposits.length?walletDeposits.map(d=>{
  const actions=d.status==="pending"?'<div class="admin-actions"><button data-wallet-decision="verified" data-id="'+esc(d.id)+'">Verifikasi & kreditkan</button><button class="admin-danger" data-wallet-decision="rejected" data-id="'+esc(d.id)+'">Tolak</button></div>':badge(d.status);
  const proof=d.proof_url?"Tersimpan (tautan tidak dibuka)":"Tidak dilampirkan";
  return '<tr><td><strong>'+esc(d.full_name||"-")+'</strong><small>'+esc(d.email)+'</small><small>'+esc(d.phone||"-")+'</small></td><td><strong>'+money(d.amount)+'</strong></td><td>'+esc(d.payment_method)+'<small>Pengirim: '+esc(d.sender_name)+'</small><small>Ref: '+esc(d.payment_reference||"-")+'</small></td><td>'+proof+'</td><td>'+badge(d.status)+'<small>'+esc(d.admin_notes||"")+'</small><small>'+esc(date(d.created_at))+'</small></td><td>'+actions+'</td></tr>';
 }).join(""):'<tr><td colspan="6" class="admin-empty">Belum ada pengajuan deposit.</td></tr>';
 $("walletDepositsBody").querySelectorAll("[data-wallet-decision]").forEach(b=>b.addEventListener("click",async()=>{
  const decision=b.dataset.walletDecision;
  const promptText=decision==="verified"?"Pastikan dana benar-benar masuk dan nominal cocok. Database akan mengkreditkan saldo satu kali. Lanjutkan?":"Tolak pengajuan deposit ini?";
  if(!confirm(promptText))return;
  const notes=prompt(decision==="verified"?"Catatan verifikasi (opsional):":"Alasan penolakan (disarankan):")||null;
  b.disabled=true;
  try{
   await rpc("admin_review_wallet_deposit",{p_request_id:b.dataset.id,p_decision:decision,p_notes:notes});
   await loadAll();
   notice(decision==="verified"?"Deposit diverifikasi dan saldo anggota dikreditkan.":"Pengajuan deposit ditolak.","success");
  }catch(e){notice("Gagal memproses deposit: "+e.message,"error");b.disabled=false;}
 }));
}

function renderAllTransactions(){
 const rows=allTransactions||[];
 const totalIn=rows.filter(x=>Number(x.amount)>0&&["verified","processing","completed","fulfilled","paid"].includes(x.status)).reduce((a,x)=>a+Number(x.amount),0);
 const totalOut=rows.filter(x=>Number(x.amount)<0&&x.status==="paid").reduce((a,x)=>a+Math.abs(Number(x.amount)),0);
 $("allTransactionsCount").textContent=rows.length;
 $("allTransactionsIn").textContent=money(totalIn);
 $("allTransactionsOut").textContent=money(totalOut);
 $("allTransactionsBody").innerHTML=rows.length?rows.map(x=>{
  const amount=Number(x.amount||0);
  const amountText=(amount<0?"−":"")+money(Math.abs(amount));
  return '<tr><td><strong>'+esc(date(x.created_at))+'</strong><small>'+esc(x.reference||"-")+'</small></td><td><strong>'+esc(x.customer_name||"-")+'</strong><small>'+esc(x.contact||"-")+'</small></td><td>'+esc(x.category)+'</td><td>'+esc(x.description||"-")+'</td><td><strong>'+amountText+'</strong></td><td>'+esc(x.payment_method||"-")+'</td><td>'+badge(x.status)+'</td></tr>';
 }).join(""):'<tr><td colspan="7" class="admin-empty">Belum ada transaksi tercatat.</td></tr>';
}
function renderReports(){
 $("salesCount").textContent=salesSummary.orders??0;$("salesRevenue").textContent=money(salesSummary.revenue);$("salesCost").textContent=money(salesSummary.cost);$("salesProfit").textContent=money(salesSummary.profit);
  $("reportCount").textContent=payments.length;
  $("reportPending").textContent=payments.filter(p=>p.status==="pending").length;
  $("reportVerified").textContent=payments.filter(p=>p.status==="verified").length;
  $("reportRejected").textContent=payments.filter(p=>p.status==="rejected").length;
  const months=new Map();
  payments.filter(p=>p.status==="verified").forEach(p=>{
    const d=new Date(p.verified_at||p.created_at),key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");
    const item=months.get(key)||{referral:0,reseller:0,total:0};
    item[p.membership_type]+=Number(p.amount);item.total+=Number(p.amount);months.set(key,item);
  });
  const list=[...months.entries()].sort((a,b)=>b[0].localeCompare(a[0]));
  $("reportBody").innerHTML=list.length?list.map(([month,v])=>'<tr><td>'+esc(month)+'</td><td>'+money(v.referral)+'</td><td>'+money(v.reseller)+'</td><td><strong>'+money(v.total)+'</strong></td></tr>').join(""):'<tr><td colspan="4" class="admin-empty">Belum ada pembayaran terverifikasi.</td></tr>';
}
function renderAudit(items){
  $("auditBody").innerHTML=items.length?items.map(a=>'<tr><td>'+esc(a.admin_email||"-")+'</td><td>'+esc(a.action)+'</td><td>'+esc(a.entity_type)+'<small>'+esc(a.entity_id||"-")+'</small></td><td><small>'+esc(JSON.stringify(a.details||{}))+'</small></td><td>'+esc(date(a.created_at))+'</td></tr>').join(""):'<tr><td colspan="5" class="admin-empty">Belum ada aktivitas tercatat.</td></tr>';
}
async function logout(){if(!db)return;const r=await db.auth.signOut();if(r.error){notice("Gagal keluar: "+r.error.message,"error");return;}location.href="index.html";}
start();
