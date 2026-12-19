const ADMIN_WA = "62895429626389";
const SUPABASE_URL = "https://elnogtjicbnnvmtdkvyl.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_eXJER2D0pVt3Yk8nXzelZA_Sctr9AkN";
const money = n => new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:0}).format(n);
const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let supabaseClient = null;
try {
  if (window.supabase && typeof window.supabase.createClient === "function") {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { storageKey: "dukuncheat_customer_auth", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
  }
} catch (error) {
  console.error("Supabase gagal diinisialisasi:", error);
}
let catalog=[],productDetails={},storeGames=[],selectedOrder=null,joinType="referral",currentUser=null,member=null,memberLoadError="",authMode="login",signupTermsRevealed=false,activeCategory="all",activeGame="all",productBannerIndex=0,productBannerTimer=null,productBannerControlsBound=false;

async function init(){
  // Maintenance gate: hanya akun pemilik toko yang sudah diverifikasi Supabase boleh melewati halaman maintenance.
  try {
    const maintenanceEnabled = window.__DUKUN_MAINTENANCE_CHECK__
      ? await window.__DUKUN_MAINTENANCE_CHECK__
      : false;
    if (maintenanceEnabled) {
      if (!supabaseClient) { location.replace("/maintenance.html"); return; }
      const verified = await supabaseClient.auth.getUser();
      const ownerEmail = String(verified.data?.user?.email || "").toLowerCase();
      if (verified.error || ownerEmail !== "rifkykawitwicaksono@gmail.com") {
        location.replace("/maintenance.html");
        return;
      }
    }
    document.documentElement.classList.remove("maintenance-check");
  } catch (maintenanceError) {
    console.error("Pemeriksaan akses maintenance gagal:", maintenanceError);
    location.replace("/maintenance.html");
    return;
  }
  $("year").textContent=new Date().getFullYear();
  $("contactLink").href="https://wa.me/"+ADMIN_WA+"?text="+encodeURIComponent("Halo admin DUKUN CHEAT, saya ingin bertanya.");
  loadSiteAnnouncements();
  loadStoreActivity();
  setInterval(loadStoreActivity,120000);
  setInterval(renderStoreActivity,8000);
  try{
    // Muat kategori game terlebih dahulu agar nama game tetap tampil meski katalog produk bermasalah.
    storeGames=[];
    if(supabaseClient){
      try{
        const gamesResult=await supabaseClient.from("store_games")
          .select("id,name,sort_order,is_active")
          .eq("is_active",true).order("sort_order").order("name");
        if(!gamesResult.error)storeGames=gamesResult.data||[];
        else console.warn("Master game gagal dimuat:",gamesResult.error.message);
      }catch(gameError){console.warn("Master game gagal dimuat:",gameError);}
    }
    if(!storeGames.length)storeGames=[
      {name:"Free Fire",sort_order:10},
      {name:"8 Ball Pool",sort_order:20},
      {name:"Mobile Legends",sort_order:30},
      {name:"Point Blank",sort_order:40}
    ];
    populateCategories();

    if(!supabaseClient)throw new Error("Koneksi Supabase tidak tersedia. Katalog dinonaktifkan agar produk cadangan yang mungkin sudah usang tidak ditampilkan.");
    // Supabase adalah satu-satunya sumber katalog aktif. Jangan tampilkan katalog JSON lama
    // ketika database kosong atau gagal dibaca, karena bisa menampilkan produk/harga usang.
    const live=await supabaseClient.from("store_products")
      .select("product,variant,public_price,reseller_price,is_active,in_stock,is_recommended,is_recommendation_copy")
      .eq("is_active",true).order("sort_order").order("product").order("variant");
    if(live.error)throw new Error("Katalog Supabase gagal dimuat: "+live.error.message);
    catalog=(live.data||[]).map(p=>({
      product:p.product,variant:p.variant,inStock:p.in_stock,
      publicPrice:p.public_price,resellerPrice:p.reseller_price,
      isRecommended:!!p.is_recommended,isRecommendationCopy:!!p.is_recommendation_copy
    }));
    catalog=catalog.map(p=>({...p,product:/^NEXORA iOS & Android$/i.test(p.product)?"RezzX iOS & Android":p.product,
      isRecommended:!!p.isRecommended,isRecommendationCopy:!!p.isRecommendationCopy
    }));
    // Ambil konten detail agar pelanggan dapat membacanya langsung di kartu katalog.
    productDetails={};
    if(supabaseClient){
      const detailResult=await supabaseClient.from("store_product_details")
        .select("product,game,platform,operational_status,description,instructions,requirements,warranty,additional_info");
      if(!detailResult.error){
        (detailResult.data||[]).forEach(item=>{const key=/^NEXORA iOS & Android$/i.test(item.product)?"RezzX iOS & Android":item.product;productDetails[key]=item;});
      }else{
        console.warn("Konten detail produk belum dapat dimuat:",detailResult.error.message);
      }
    }
    $("productCount").textContent=catalog.length;
    populateCategories();renderProducts();renderProductShowcase();renderRecommendedProducts();
  }catch(error){
    console.error("Katalog produk gagal dimuat:",error);
    // Jangan biarkan kegagalan katalog mengosongkan tombol kategori game.
    populateCategories();
    $("productGrid").innerHTML='<div class="empty">Katalog belum bisa dimuat. Periksa koneksi dan sumber katalog.</div>';
  }
  $("searchInput").addEventListener("input",renderProducts);
  document.querySelector(".catalog-filter-stack").addEventListener("click",event=>{
    const back=event.target.closest("[data-game-back]");
    if(back){
      activeGame="all";activeCategory="all";populateCategories();
      $("categoryTabs").hidden=true;
      renderProducts();return;
    }
    const platformBack=event.target.closest("[data-category-back]");
    if(platformBack){
      activeCategory="all";
      populateCategories();
      $("categoryTabs").hidden=false;
      renderProducts();return;
    }
    const button=event.target.closest("[data-game]");
    if(!button)return;
    activeGame=button.dataset.game;
    const isPointBlank=activeGame.toLowerCase()==="point blank";
    activeCategory=isPointBlank?"PC/Laptop":"all";
    populateCategories();
    $("categoryTabs").hidden=activeGame==="all";
    document.querySelectorAll("[data-category]").forEach(x=>{
      const isPc=x.dataset.category==="PC/Laptop";
      x.hidden=isPc?!isPointBlank:isPointBlank;
      x.classList.toggle("active",isPointBlank&&isPc);
    });
    renderProducts();
  });
  $("categoryTabs").addEventListener("click",event=>{const button=event.target.closest("[data-category]");if(!button)return;activeCategory=button.dataset.category;populateCategories();renderProducts();});
  $("openAccount").addEventListener("click",openAccount);
  $("manageAccount").addEventListener("click",openAccount);
  $("closeAccount").addEventListener("click",()=>$("accountDialog").close());
  $("authForm").addEventListener("submit",handleAuthSubmit);
  $("loginModeBtn").addEventListener("click",()=>setAuthMode("login"));
  $("signupModeBtn").addEventListener("click",()=>setAuthMode("signup"));
  $("accountDialog").addEventListener("click",event=>{if(event.target===$("accountDialog"))$("accountDialog").close();});
  setAuthMode("login");
  $("saveProfile").addEventListener("click",saveProfile);
  $("memberPayoutForm").addEventListener("submit",submitMemberPayout);
  $("walletDepositForm").addEventListener("submit",submitWalletDeposit);
  $("walletDepositAmount").addEventListener("input",updateWalletPaymentAmount);
  updateWalletPaymentAmount();
  $("logout").addEventListener("click",logout);
  $("sendOrder").addEventListener("click",sendOrder);
  $("trackingForm").addEventListener("submit",trackOrder);
  $("trackingCode").addEventListener("input",e=>{e.target.value=e.target.value.toUpperCase();});
  $("requestJoin").addEventListener("click",requestJoin);
  document.querySelectorAll("[data-close]").forEach(button=>button.addEventListener("click",()=>$(button.dataset.close).close()));
  document.querySelectorAll("[data-join]").forEach(button=>button.addEventListener("click",()=>openJoin(button.dataset.join)));
  // Katalog dan interaksi dasar tetap berjalan walau CDN/auth Supabase bermasalah.
  if (!supabaseClient) {
    setAuthMessage("Layanan akun belum termuat. Muat ulang halaman atau periksa koneksi internet.");
    updateMemberUI();
    return;
  }
  try {
    const result = await supabaseClient.auth.getSession();
    currentUser = result.data?.session?.user || null;
    await refreshMember();
    supabaseClient.auth.onAuthStateChange((_event, session) => {
      currentUser = session?.user || null;
      Promise.resolve().then(() => refreshMember());
    });
  } catch (error) {
    console.error("Inisialisasi sesi gagal:", error);
    updateMemberUI();
    setAuthMessage("Katalog tetap tersedia, tetapi layanan akun gagal terhubung. Coba muat ulang.");
  }
}



async function loadSiteAnnouncements(){
  const ticker=$("siteAnnouncementTicker"),track=$("siteAnnouncementTrack");
  if(!ticker||!track||!supabaseClient)return;
  try{
    const {data,error}=await supabaseClient.from("site_announcements").select("message").eq("is_active",true).order("sort_order").order("created_at");
    if(error)throw error;
    const messages=(data||[]).map(row=>String(row.message||"").trim()).filter(Boolean);
    if(!messages.length){ticker.hidden=true;track.innerHTML="";return;}
    const items=messages.map(message=>'<span class="site-announcement-item">'+esc(message)+'</span>').join("");
    track.innerHTML=items+ '<span class="site-announcement-copy" aria-hidden="true">'+items+'</span>';
    ticker.hidden=false;
  }catch(error){
    ticker.hidden=true;
    console.warn("Pengumuman website belum dapat dimuat:",error.message||error);
  }
}

let storeActivityItems=[],storeActivityIndex=0,storeActivityLoaded=false,storeActivityLoading=false;
async function loadStoreActivity(){
  if(!supabaseClient||storeActivityLoading)return;
  storeActivityLoading=true;
  try{
    const {data,error}=await supabaseClient.rpc("get_public_store_activity");
    if(error)throw error;
    const payload=data&&typeof data==="object"?data:{};
    storeActivityItems=Array.isArray(payload.activities)?payload.activities:[];
    storeActivityIndex=0;
    storeActivityLoaded=true;
    const count=Number(payload.total_sold||0);
    $("todaySoldCount").textContent=count.toLocaleString("id-ID");
    renderStoreActivity();
  }catch(error){
    console.warn("Aktivitas toko belum dapat dimuat:",error.message||error);
    if(!storeActivityLoaded){
      $("todaySoldCount").textContent="—";
      $("storeActivityToast").hidden=true;
    }
  }finally{
    storeActivityLoading=false;
  }
}
function renderStoreActivity(){
  const toast=$("storeActivityToast");
  if(!toast)return;
  if(!storeActivityItems.length){
    toast.hidden=true;
    return;
  }
  toast.hidden=false;
  const item=storeActivityItems[storeActivityIndex%storeActivityItems.length];
  const qty=Number(item.quantity||1);
  $("storeActivityTitle").textContent="Pesanan baru diproses";
  $("storeActivityDetail").textContent=String(item.product||"Produk digital")+(item.variant?" · "+item.variant:"")+(qty>1?" · "+qty+" item":"");
  const created=Date.parse(item.activity_at||"");
  let relative="Hari ini";
  if(Number.isFinite(created)){
    const minutes=Math.max(0,Math.floor((Date.now()-created)/60000));
    relative=minutes<1?"Baru saja":minutes<60?minutes+" menit yang lalu":Math.floor(minutes/60)<24?Math.floor(minutes/60)+" jam yang lalu":"Hari ini";
  }
  $("storeActivityTime").textContent="Pesanan terverifikasi · "+relative;
  storeActivityIndex=(storeActivityIndex+1)%storeActivityItems.length;
}

function productPlatform(name){
  const n=String(name||"").toLowerCase();
  const detailPlatform=String(productDetails[name]?.platform||"").trim().toLowerCase();
  if(detailPlatform==="pc/laptop"||detailPlatform==="pc"||detailPlatform==="laptop")return "PC/Laptop";
  if(detailPlatform.includes("root")&&detailPlatform.includes("android")&&detailPlatform.includes("ios"))return "Root Android & iOS";
  if(detailPlatform.includes("root")&&detailPlatform.includes("ios"))return "Root iOS";
  if(detailPlatform.includes("root"))return "Root Android"; // nilai lama "Root" diperlakukan sebagai Root Android.
  if(detailPlatform.includes("android")&&detailPlatform.includes("ios"))return "Android & iOS";
  if(detailPlatform.includes("ios"))return "iOS";
  if(detailPlatform.includes("android"))return "Android";
  if(/\broot\b|rooted|root access/.test(n))return "Root Android";
  if(n.includes("ios")&&n.includes("android"))return "Android & iOS";
  if(n.includes("ios")||n.includes("gbox")||n.includes("esign")||n==="migul")return "iOS";
  if(n.includes("point blank"))return "PC/Laptop";
  return "Android";
}

function productVisual(name){
  const n=String(name||"").toLowerCase();
  // Logo produk dari tautan gambar yang diberikan pemilik DUKUN CHEAT.
  const images=[
    ["rezzx","https://i.ibb.co/3y1DSTHk/1b69d74b-4b25-4a45-bab7-f52b7555e157.png"],
    ["phantom","https://i.ibb.co/35mxHncP/adf97f78-365c-46dd-b1a3-c68fb4a2c23a.webp"],
    ["migul","https://i.ibb.co/08j0Ffj/bdb54de0-076b-41f6-b871-b05ad5e30905.png"],
    ["esign","https://i.ibb.co/gbj9wtwS/0c73abf9-a04a-4e0d-8f69-2737af1ef05b.png"],
    ["silent cheats","https://i.ibb.co/WN9BhSC2/489e82c1-3e16-42ce-b930-83eb176f91fc.webp"],
    ["prime hook","https://i.ibb.co/ymSFqrq7/ea205347-7423-448e-bf61-eeef24ba04a7.jpg"],
    ["pato","https://i.ibb.co/F4j3qdCq/8c2ad532-5797-479e-b880-2e7900ac2cc4.png"],
    ["hg cheats","https://i.ibb.co/8nqpY8Tt/dadf8694-c3c2-42ef-8ab4-96f8cebdcebb.png"],
    ["xreg","https://i.ibb.co/mrSNRsnn/0c3a311d-1b27-4cc3-850d-c1a8d1076210.jpg"],
    ["drip client","https://i.ibb.co/SXZq5g4F/a4e1b5f1-1cc2-4a4a-a4ee-c5eda07e806d.jpg"]
  ];
  const match=images.find(([key])=>n.includes(key));
  return match?'<img src="'+match[1]+'" alt="'+esc(name)+'" loading="lazy" referrerpolicy="no-referrer">':'◆';
}
function productDescription(name){
  const n=String(name||"").toLowerCase();
  const descriptions=[["drip client root","Paket akses digital Android untuk perangkat dengan kebutuhan root. Periksa kompatibilitas perangkat."],["drip client apk","Paket akses digital Android. Pilih masa aktif yang sesuai sebelum memesan."],["hg cheats","Paket akses digital Android dengan pilihan masa aktif."],["pato team","Paket akses digital dengan pilihan varian Orange dan Blue."],["prime hook","Paket akses digital Android dengan beberapa pilihan masa aktif."],["silent cheats","Paket akses digital Android. Ketersediaan mengikuti stok tiap varian."],["certificate gbox","Layanan sertifikat untuk ekosistem iOS. Perhatikan masa berlaku dan ketentuan garansi."],["migul","Paket akses digital iOS dengan pilihan masa aktif."],["drip client wire","Paket akses digital untuk Android dan iOS. Pastikan kompatibilitas perangkat."],["phantom","Paket akses digital lintas platform dengan beberapa pilihan durasi."],["xreg","Paket akses digital lintas platform. Pilih durasi yang tersedia."],["nexora","Paket akses digital lintas platform dengan beberapa pilihan masa aktif."]];
  return descriptions.find(([key])=>n.includes(key))?.[1]||"Pilih varian yang tersedia dan periksa detail pesanan sebelum melanjutkan.";
}

function populateCategories(){
  const gameGrid=$("gameFilterGrid");
  const allGamesRow=$("gameTabs");
  const selectedGame=storeGames.find(g=>g.name===activeGame);
  if(gameGrid){
    const names=storeGames.map(g=>g.name);
    if(activeGame!=="all"&&!names.includes(activeGame))activeGame="all";
    const current=storeGames.find(g=>g.name===activeGame);
    if(activeGame!=="all"&&current){
      gameGrid.innerHTML='<button class="category-tab game-back-button" data-game-back type="button">← Semua Game</button><span class="selected-game-label">'+esc(current.name.toLocaleUpperCase("id-ID"))+'</span>';
    }else{
      gameGrid.innerHTML=storeGames.map(g=>'<button class="category-tab" data-game="'+esc(g.name)+'" type="button">'+esc(g.name.toLocaleUpperCase("id-ID"))+'</button>').join("");
    }
    if(allGamesRow)allGamesRow.hidden=activeGame!=="all";
    document.querySelectorAll("[data-game]").forEach(x=>x.classList.toggle("active",x.dataset.game===activeGame));
  }
  const labels=["Android","iOS","Android & iOS","Root Android","Root iOS","Root Android & iOS","PC/Laptop"];
  const counts=Object.fromEntries(labels.map(label=>[label,0]));
  const groups=new Map();
  catalog.forEach(p=>{
    if(p.isRecommendationCopy)return;
    if(activeGame!=="all"&&productGame(p.product)!==activeGame)return;
    if(!groups.has(p.product))groups.set(p.product,[]);
    groups.get(p.product).push(p);
  });
  for(const [name,items] of groups){
    const platform=productPlatform(name);
    counts[platform]=(counts[platform]||0)+items.length;
  }
  const displayName=label=>label==="Root Android"?"Android Root":label==="Root iOS"?"iOS Bypass":label==="Root Android & iOS"?"Root Android & iOS Bypass":label==="PC/Laptop"?"PC / Laptop":label;
  if(activeGame!=="all"&&gameGrid){
    if(activeCategory!=="all"){
      const chosen=displayName(activeCategory);
      $("categoryTabs").innerHTML='<button class="category-tab platform-back-button" data-category-back type="button">← Semua Perangkat</button><span class="selected-platform-label">'+esc(chosen.toLocaleUpperCase("id-ID"))+'</span>';
    }else{
      const availableLabels=labels.filter(label=>counts[label]>0);
      $("categoryTabs").innerHTML=availableLabels.map(label=>'<button class="category-tab" data-category="'+esc(label)+'" type="button">'+esc(displayName(label))+' · '+counts[label]+'</button>').join("");
    }
  }
}
function productGame(name){
  return String(productDetails[name]?.game||"Free Fire").trim()||"Free Fire";
}

function isProductMaintenance(name){return String(productDetails[name]?.operational_status||'unknown').toLowerCase()==='offline';}
function renderInlineProductDetails(name){
  const d=productDetails[name];
  if(!d)return '<details class="inline-product-details"><summary>Lihat detail produk</summary><div class="inline-detail-body"><p class="inline-detail-empty">Detail produk belum diisi admin.</p></div></details>';
  const status=["online","offline","unknown"].includes(String(d.operational_status||"unknown").toLowerCase())?String(d.operational_status||"unknown").toLowerCase():"unknown";
  const labels={online:"Online — aman digunakan",offline:"Offline — sedang maintenance, jangan ditransaksikan",unknown:"Unknown — status belum diketahui"};
  const section=(title,value)=>value?'<section class="inline-detail-section"><h4>'+title+'</h4><p>'+esc(value)+'</p></section>':'';
  return '<details class="inline-product-details"><summary>Lihat detail produk</summary><div class="inline-detail-body"><div class="inline-detail-status"><span class="status-led '+status+'" aria-hidden="true"></span>'+labels[status]+'</div>'+
    (d.platform?'<span class="inline-detail-platform">'+esc(d.platform)+'</span>':'')+
    section("Deskripsi produk",d.description)+section("Cara top up / instalasi",d.instructions)+section("Persyaratan perangkat",d.requirements)+section("Garansi & ketentuan",d.warranty)+section("Informasi tambahan",d.additional_info)+
    '</div></details>';
}


function setProductBanner(index){
  const track=$("productBannerTrack"),dots=$("productBannerDots");
  if(!track||!dots)return;
  const slides=track.querySelectorAll(".product-banner-slide");
  if(!slides.length)return;
  productBannerIndex=(index+slides.length)%slides.length;
  track.style.transform="translateX(-"+(productBannerIndex*100)+"%)";
  dots.querySelectorAll("button").forEach((dot,i)=>{
    dot.classList.toggle("active",i===productBannerIndex);
    dot.setAttribute("aria-current",i===productBannerIndex?"true":"false");
  });
}
function stopProductBannerAuto(){
  if(productBannerTimer){clearInterval(productBannerTimer);productBannerTimer=null;}
}
function startProductBannerAuto(){
  stopProductBannerAuto();
  if(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches)return;
  if($("productBannerTrack")?.querySelectorAll(".product-banner-slide").length>1){
    productBannerTimer=setInterval(()=>setProductBanner(productBannerIndex+1),4800);
  }
}
function hasSellPrice(product){
  const price=member?.resellerActive===true?product.resellerPrice:product.publicPrice;
  return price!==null&&price!==undefined&&Number.isFinite(Number(price))&&Number(price)>0;
}
function renderProductShowcase(){
  const track=$("productBannerTrack"),dots=$("productBannerDots"),carousel=$("productBannerCarousel");
  if(!track||!dots||!carousel)return;
  const groups=[...new Map(catalog.filter(p=>!p.isRecommendationCopy).map(p=>[p.product,null])).keys()].map(name=>({
    name,items:catalog.map((p,index)=>({...p,_index:index})).filter(p=>p.product===name&&!p.isRecommendationCopy)
  }));
  if(!groups.length){track.innerHTML='<div class="empty">Belum ada produk untuk ditampilkan.</div>';dots.innerHTML="";return;}
  track.innerHTML=groups.map((group,index)=>{
    const maintenance=isProductMaintenance(group.name);
    const available=group.items.filter(p=>p.inStock&&hasSellPrice(p)&&!maintenance);
    const chosen=available[0]||group.items[0];
    const prices=available.map(p=>Number(member?.resellerActive===true?p.resellerPrice:p.publicPrice)).filter(n=>Number.isFinite(n)&&n>0);
    const startingPrice=prices.length?'<span class="product-banner-price">Mulai '+money(Math.min(...prices))+'</span>':'<span class="product-banner-price">Harga / stok perlu dikonfirmasi</span>';
    return '<article class="product-banner-slide" aria-label="Produk '+(index+1)+' dari '+groups.length+'">'+
      '<div class="product-banner-art"><span class="product-banner-orbit"></span><span class="product-banner-icon" aria-hidden="true">'+productVisual(group.name)+'</span><span class="product-banner-art-label">DIGITAL PRODUCT</span></div>'+
      '<div class="product-banner-copy"><span class="platform-tag">'+esc(productPlatform(group.name))+'</span><span class="product-banner-count">'+(maintenance?'Maintenance':available.length?available.length+' dari '+group.items.length+' varian tersedia':'Stok belum tersedia')+'</span>'+
      '<h3>'+esc(group.name)+'</h3><p>'+esc(productDescription(group.name))+'</p>'+startingPrice+
      '<button class="btn btn-primary product-banner-order" type="button" data-banner-order="'+chosen._index+'" '+(!available.length?'disabled':'')+'>'+(maintenance?'Sedang Maintenance':available.length?'Pesan produk':'Stok tidak tersedia')+' <span aria-hidden="true">↗</span></button></div></article>';
  }).join("");
  dots.innerHTML=groups.map((group,index)=>'<button type="button" class="'+(index===0?'active':'')+'" data-banner-slide="'+index+'" aria-label="Tampilkan banner '+esc(group.name)+'" aria-current="'+(index===0?'true':'false')+'"></button>').join("");
  if(!productBannerControlsBound){
    carousel.addEventListener("click",event=>{
      const order=event.target.closest("[data-banner-order]");
      if(order&&!order.disabled){openOrder(catalog[Number(order.dataset.bannerOrder)]);return;}
      const dot=event.target.closest("[data-banner-slide]");
      if(dot)setProductBanner(Number(dot.dataset.bannerSlide));
    });
    $("productBannerPrev").addEventListener("click",()=>setProductBanner(productBannerIndex-1));
    $("productBannerNext").addEventListener("click",()=>setProductBanner(productBannerIndex+1));
    carousel.addEventListener("mouseenter",stopProductBannerAuto);
    carousel.addEventListener("mouseleave",startProductBannerAuto);
    carousel.addEventListener("focusin",stopProductBannerAuto);
    carousel.addEventListener("focusout",event=>{if(!carousel.contains(event.relatedTarget))startProductBannerAuto();});
    productBannerControlsBound=true;
  }
  productBannerIndex=Math.min(productBannerIndex,groups.length-1);
  setProductBanner(productBannerIndex);
  startProductBannerAuto();
}

function renderRecommendedProducts(){
  const target=$("recommendedGrid");
  const section=$("produk-rekomendasi");
  const navLink=document.querySelector('nav a[href="#produk-rekomendasi"]');
  if(!target||!section)return;
  const grouped=new Map();
  catalog.forEach((product,index)=>{
    if(!product.isRecommended)return;
    const key=String(product.product||"").trim();
    if(!key)return;
    if(!grouped.has(key))grouped.set(key,{name:key,items:[]});
    grouped.get(key).items.push({...product,_index:index});
  });
  const groups=[...grouped.values()];
  if(!groups.length){
    target.innerHTML="";
    section.hidden=true;
    section.style.display="none";
    if(navLink)navLink.style.display="none";
    return;
  }
  section.hidden=false;
  section.style.display="";
  if(navLink)navLink.style.display="";
  target.innerHTML=groups.map((group,index)=>{
    const maintenance=isProductMaintenance(group.name);
    const available=group.items.filter(p=>p.inStock&&hasSellPrice(p)&&!maintenance);
    const current=available[0]||group.items[0];
    const options=group.items.map(p=>'<option value="'+p._index+'" '+(p._index===current._index?'selected':'')+' '+(!p.inStock?'disabled':'')+'>'+esc(p.variant)+(p.inStock?'':' — Stok habis')+'</option>').join("");
    const price=member?.resellerActive===true?current.resellerPrice:current.publicPrice;
    return '<article class="product-card grouped-product recommended-card" data-recommended-card="'+index+'"><div class="product-card-top"><span class="recommended-label">★ REKOMENDASI</span><span class="variant-count">'+group.items.length+' varian</span></div><div class="product-visual"><span class="product-icon" aria-hidden="true">'+productVisual(group.name)+'</span><div class="product-visual-copy"><span>PRODUK PILIHAN</span><strong>'+(maintenance?'Sedang Maintenance':available.length?available.length+' varian tersedia':'Stok belum tersedia')+'</strong></div></div><h3>'+esc(group.name)+'</h3><label class="variant-picker-label">Pilih durasi / varian<select class="variant-picker" data-recommended-picker="'+index+'">'+options+'</select></label><div class="price-row"><div><div class="price-caption">'+(member?.resellerActive===true?"Harga reseller":"Harga publik")+'</div><div class="price-value" data-recommended-price>'+(!current.inStock?'Stok habis':price==null?'Harga belum ditetapkan':money(price))+'</div></div><span class="price-caption">IDR</span></div><button class="btn btn-primary" data-recommended-order="'+current._index+'" '+(maintenance||!current.inStock||!hasSellPrice(current)?'disabled':'')+'>'+(maintenance?'Sedang Maintenance':current.inStock?'Pesan produk':'Stok tidak tersedia')+'</button></article>';
  }).join("");
  target.querySelectorAll("[data-recommended-picker]").forEach(select=>select.addEventListener("change",()=>{
    const product=catalog[Number(select.value)],card=select.closest("[data-recommended-card]");
    const price=member?.resellerActive===true?product.resellerPrice:product.publicPrice;
    const button=card.querySelector("[data-recommended-order]");
    button.dataset.recommendedOrder=String(Number(select.value));
    const maintenance=isProductMaintenance(product.product);
    button.disabled=maintenance||!product.inStock||!hasSellPrice(product);
    button.textContent=maintenance?"Sedang Maintenance":product.inStock?"Pesan produk":"Stok tidak tersedia";
    card.querySelector("[data-recommended-price]").textContent=maintenance?"Sedang Maintenance":!product.inStock?"Stok habis":price==null?"Harga belum ditetapkan":money(price);
  }));
  target.querySelectorAll("[data-recommended-order]").forEach(button=>button.addEventListener("click",()=>openOrder(catalog[Number(button.dataset.recommendedOrder)])));
}

function productPlatformRank(name){
  const platform=productPlatform(name);
  return ({"Android":0,"iOS":1,"Android & iOS":2,"Root Android":3,"Root iOS":4,"Root Android & iOS":5,"PC/Laptop":6})[platform]??7;
}
function compareProductGroups(a,b){
  return productPlatformRank(a)-productPlatformRank(b)||String(a).localeCompare(String(b),"id",{numeric:true,sensitivity:"base"});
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
function renderProducts(){
  const q=$("searchInput").value.toLowerCase().trim();
  const groups=new Map();
  catalog.forEach((p,index)=>{
    if(p.isRecommendationCopy)return;
    if(!groups.has(p.product))groups.set(p.product,[]);
    groups.get(p.product).push({...p,_index:index});
  });
  const visible=[...groups.entries()].map(([name,items])=>{
    const platform=productPlatform(name);
    const matches=items.filter(p=>!q||(p.product+" "+p.variant).toLowerCase().includes(q));
    return {name,platform,items:(matches.length?matches:[]).sort(compareProductVariants),allItems:items};
  }).filter(g=>g.items.length&&(activeGame==="all"||productGame(g.name)===activeGame)&&(activeCategory==="all"||g.platform===activeCategory)).sort((a,b)=>productPlatformRank(a.name)-productPlatformRank(b.name)||a.name.localeCompare(b.name,"id",{sensitivity:"base"}));
  $("catalogSummary").textContent=(activeGame==="all"?"Semua game":activeGame)+" · "+(activeCategory==="all"?"Semua perangkat":activeCategory)+" · "+visible.length+" produk · "+visible.reduce((n,g)=>n+g.items.length,0)+" varian tersedia";
  if(!visible.length){$("productGrid").innerHTML='<div class="empty">Produk tidak ditemukan pada kategori ini.</div>';return;}
  $("productGrid").innerHTML=visible.map((g,groupIndex)=>{
    const maintenance=isProductMaintenance(g.name);
    const available=g.items.filter(x=>x.inStock&&hasSellPrice(x)&&!maintenance);
    const current=available[0]||g.items[0];
    const optionMarkup=g.items.map(p=>'<option value="'+p._index+'" '+(p._index===current._index?'selected':'')+' '+(!p.inStock?'data-unavailable="true"':'')+'>'+esc(p.variant)+(p.inStock?'':' — Stok habis')+'</option>').join("");
    const price=member?.resellerActive===true?current.resellerPrice:current.publicPrice;
    return '<article class="product-card grouped-product" data-product-card="'+groupIndex+'"><div class="product-card-top"><span class="platform-tag">'+(["drip client wire ios & android","rezzx ios & android"].includes(g.name.toLowerCase())?"Cheat &amp; Tools · ":"")+esc(g.platform)+'</span><span class="variant-count">'+g.items.length+' varian</span></div><div class="product-visual"><span class="product-icon" aria-hidden="true">'+productVisual(g.name)+'</span><div class="product-visual-copy"><span>PRODUK DIGITAL</span><strong>'+(maintenance?'Sedang Maintenance':available.length?available.length+' varian tersedia':'Stok belum tersedia')+'</strong></div></div><h3>'+esc(g.name)+'</h3><label class="variant-picker-label">Pilih durasi / varian<select class="variant-picker" data-variant-picker="'+groupIndex+'">'+optionMarkup+'</select></label><div class="price-row"><div><div class="price-caption">'+(member?.resellerActive===true?"Harga reseller":"Harga publik")+'</div><div class="price-value" data-current-price>'+(!current.inStock?'Stok habis':price==null?'Harga belum ditetapkan':money(price))+'</div></div><span class="price-caption">IDR</span></div><button class="btn btn-primary" data-order="'+current._index+'" '+(maintenance||!current.inStock||!hasSellPrice(current)?'disabled':'')+'>'+(maintenance?'Sedang Maintenance':current.inStock?'Pesan produk':'Stok tidak tersedia')+'</button></article>';
  }).join("");
  document.querySelectorAll("[data-variant-picker]").forEach(select=>select.addEventListener("change",()=>{
    const product=catalog[Number(select.value)],card=select.closest("[data-product-card]");
    const reseller=member?.resellerActive===true,price=reseller?product.resellerPrice:product.publicPrice;
    const button=card.querySelector("[data-order]"),priceNode=card.querySelector("[data-current-price]");
    button.dataset.order=String(Number(select.value));const maintenance=isProductMaintenance(product.product);button.disabled=maintenance||!product.inStock||!hasSellPrice(product);
    button.textContent=maintenance?"Sedang Maintenance":product.inStock?"Pesan produk":"Stok tidak tersedia";
    priceNode.textContent=maintenance?"Sedang Maintenance":!product.inStock?"Stok habis":price==null?"Harga belum ditetapkan":money(price);
  }));
  document.querySelectorAll("[data-order]").forEach(b=>b.addEventListener("click",()=>openOrder(catalog[Number(b.dataset.order)])));
}

async function refreshMember(){
  member=null;
  memberLoadError="";
  if(!currentUser || !supabaseClient){
    updateMemberUI();
    return;
  }
  try{
    const restrictionResult=await supabaseClient.rpc("member_is_account_blocked");
    if(restrictionResult.error) throw restrictionResult.error;
    if(restrictionResult.data===true){
      memberLoadError="Akun Anda sedang dibatasi oleh administrator. Anda tidak dapat menggunakan fitur anggota. Jika merasa ini keliru, silakan hubungi admin DUKUN CHEAT melalui WhatsApp.";
      currentUser=null;
      await supabaseClient.auth.signOut();
      setAuthMessage(memberLoadError,"error");
      updateMemberUI();
      return;
    }
    const profileResult=await supabaseClient.from("profiles").select("id,full_name,phone,referral_code").eq("id",currentUser.id).maybeSingle();
    if(profileResult.error) throw profileResult.error;
    if(!profileResult.data){
      throw new Error("Profil akun belum ditemukan. Pastikan trigger pembuatan profil pada SQL setup-auth.sql sudah dijalankan.");
    }
    const membershipResult=await supabaseClient.from("memberships").select("membership_type,status").eq("user_id",currentUser.id);
    if(membershipResult.error) throw membershipResult.error;
    const active=membershipResult.data||[];
    member={
      id:currentUser.id,email:currentUser.email,
      name:profileResult.data.full_name||currentUser.user_metadata?.full_name||"",
      phone:profileResult.data.phone||currentUser.user_metadata?.phone||"",
      referralCode:profileResult.data.referral_code||"",
      referralActive:active.some(m=>m.membership_type==="referral"&&m.status==="active"),
      resellerActive:active.some(m=>m.membership_type==="reseller"&&m.status==="active")
    };
    loadMemberPayoutHistory();
    loadReferralRewardSummary();
    loadMemberWallet();
  }catch(error){
    memberLoadError=error?.message||"Gagal mengambil data anggota dari database.";
    console.error("Gagal memuat data anggota:",error);
    setProfileMessage("Gagal memuat data anggota: "+memberLoadError);
  }finally{
    updateMemberUI();
  }
}

function updateMemberUI(){
  $("accountStatus").textContent=member
    ?(member.name||member.email)+" • Referral: "+(member.referralActive?"Aktif":"Belum aktif")+" • Reseller: "+(member.resellerActive?"Aktif":"Belum aktif")
    :(currentUser?(memberLoadError?"Data anggota gagal dimuat":"Memuat data anggota..."):"Belum masuk");
  $("authPanel").hidden=!!currentUser;
  $("profilePanel").hidden=!currentUser;
  if(member){
    $("memberStatus").innerHTML="<strong>"+esc(member.name||"Anggota DUKUN CHEAT")+"</strong><br>Email: "+esc(member.email||"-")+"<br>Referral: "+(member.referralActive?"Aktif":"Belum aktif")+"<br>Reseller: "+(member.resellerActive?"Aktif":"Belum aktif");
    $("memberName").value=member.name;
    $("memberPhone").value=member.phone;
    $("memberReferralCode").value=member.referralCode;
  }else if(currentUser){
    $("memberStatus").textContent=memberLoadError
      ?"Data anggota gagal dimuat: "+memberLoadError
      :"Memuat data profil anggota...";
  }else{
    $("memberStatus").textContent="Belum ada sesi akun aktif.";
  }
  renderProducts();
  renderProductShowcase();
  renderRecommendedProducts();
}


async function loadMemberPayoutHistory(){
 const box=$("memberPayoutHistory");if(!box||!currentUser)return;
 try{
  const r=await supabaseClient.rpc("member_list_commission_payout_requests");if(r.error)throw r.error;
  const labels={pending:"Menunggu",approved:"Disetujui",rejected:"Ditolak"};
  box.innerHTML="<strong>Riwayat pengajuan</strong><br>"+(r.data?.length?r.data.map(x=>esc(new Date(x.created_at).toLocaleDateString("id-ID"))+" — "+esc(money(x.amount))+" — "+esc(labels[x.status]||x.status)+(x.admin_notes?" ("+esc(x.admin_notes)+")":"")).join("<br>"):"Belum ada pengajuan.");
 }catch(e){box.textContent="Fitur ini aktif setelah migrasi database v3 dijalankan.";}
}
async function loadReferralRewardSummary(){
 const box=$("referralRewardSummary");if(!box||!currentUser||!supabaseClient)return;
 try{
  const r=await supabaseClient.rpc("member_get_referral_reward_summary");if(r.error)throw r.error;
  const s=r.data||{},reseller=s.reseller||{},customer=s.customer||{};
  const resellerCurrent=Math.max(0,Math.min(14,Number(reseller.current_progress||0)));
  const customerCurrent=Math.max(0,Math.min(29,Number(customer.current_progress||0)));
  box.innerHTML="<strong>Progress Bonus Referral</strong><br>"+
    "<strong>Jalur Reseller — "+resellerCurrent+"/15</strong>"+
    "<progress max=\"15\" value=\""+resellerCurrent+"\" style=\"width:100%;margin:6px 0\"></progress>"+
    "<small>Total valid: "+Number(reseller.qualified_total||0).toLocaleString("id-ID")+
    " · Kurang "+Number(reseller.next_batch_remaining||15)+" · Bonus terbentuk: "+
    Number(reseller.batch_count||0).toLocaleString("id-ID")+"</small><br>"+
    "<strong>Jalur Pelanggan — "+customerCurrent+"/30</strong>"+
    "<progress max=\"30\" value=\""+customerCurrent+"\" style=\"width:100%;margin:6px 0\"></progress>"+
    "<small>Total valid: "+Number(customer.qualified_total||0).toLocaleString("id-ID")+
    " · Kurang "+Number(customer.next_batch_remaining||30)+" · Bonus terbentuk: "+
    Number(customer.batch_count||0).toLocaleString("id-ID")+"</small><br>"+
    "<small>Setiap kelompok menghasilkan bonus bersih Rp150.000 tanpa potongan atau dana cadangan.</small><br>"+
    "<strong>Saldo bonus tersedia: "+money(Number(s.available_balance||0))+"</strong>";
 }catch(e){
  box.textContent="Ringkasan referral belum dapat dimuat. Muat ulang halaman atau hubungi admin.";
  console.warn("Ringkasan referral:",e.message||e);
 }
}

async function submitMemberPayout(e){
 e.preventDefault();if(!currentUser){setProfileMessage("Silakan login terlebih dahulu.");return;}
 const amount=Number($("memberPayoutAmount").value),method=$("memberPayoutMethod").value,account=$("memberPayoutAccount").value.trim(),notes=$("memberPayoutNotes").value.trim(),button=e.submitter;
 button.disabled=true;
 try{
  const r=await supabaseClient.rpc("member_request_commission_payout",{p_amount:amount,p_method:method,p_account:account,p_notes:notes||null});
  if(r.error)throw r.error;$("memberPayoutForm").reset();await loadMemberPayoutHistory();
  setProfileMessage("Pengajuan pencairan terkirim dan menunggu pemeriksaan admin.","success");
 }catch(err){setProfileMessage("Pengajuan gagal: "+err.message);}
 finally{button.disabled=false;}
}


function updateWalletPaymentAmount(){
 const amount=Number($("walletDepositAmount")?.value||0);
 const target=$("walletPaymentAmount");
 if(target)target.textContent=amount>=10000&&Number.isSafeInteger(amount)?money(amount):"Masukkan nominal minimal Rp10.000";
}

async function loadPublicPaymentInstructions(){
 const box=$("walletPaymentInstructions");if(!box||!supabaseClient)return;
 try{
  const r=await supabaseClient.rpc("get_public_payment_instructions");if(r.error)throw r.error;
  const p=r.data||{};
  if(!p.available){box.textContent="Pembayaran DANA belum diaktifkan admin. Hubungi admin sebelum melakukan transfer.";return;}
  box.innerHTML="<strong>Transfer DANA</strong><br>Nomor: <strong>"+esc(p.account_number)+"</strong><br>Nama penerima: <strong>"+esc(p.account_name)+"</strong><br>"+esc(p.instructions)+"<br><small>Pastikan nama dan nomor penerima cocok sebelum transfer.</small>";
 }catch(e){box.textContent="Tujuan pembayaran belum dapat dimuat. Hubungi admin sebelum transfer.";console.warn("Payment instructions:",e.message);}
}

async function loadMemberWallet(){
 const balance=$("walletBalance"),deposits=$("walletDepositHistory"),transactions=$("walletTransactionHistory");
 if(!currentUser||!supabaseClient)return;
 try{
  const r=await supabaseClient.rpc("member_get_wallet");if(r.error)throw r.error;
  const data=r.data||{};balance.textContent=money(Number(data.balance||0));
  const statuses={pending:"Menunggu verifikasi",verified:"Terverifikasi",rejected:"Ditolak"};
  deposits.innerHTML=(data.deposits||[]).length?(data.deposits||[]).map(d=>'<div class="wallet-history-item"><strong>'+esc(money(d.amount))+'</strong> · '+esc(d.payment_method)+' · '+esc(statuses[d.status]||d.status)+'<small>'+esc(new Date(d.created_at).toLocaleString("id-ID"))+(d.admin_notes?' · Catatan admin: '+esc(d.admin_notes):'')+'</small></div>').join(""):"Belum ada pengajuan deposit.";
  transactions.innerHTML=(data.transactions||[]).length?(data.transactions||[]).map(t=>'<div class="wallet-history-item"><strong class="'+(t.direction==="credit"?"wallet-credit":"wallet-debit")+'">'+(t.direction==="credit"?"+":"−")+esc(money(t.amount))+'</strong> · '+esc(t.description)+'<small>'+esc(new Date(t.created_at).toLocaleString("id-ID"))+'</small></div>').join(""):"Belum ada transaksi saldo.";
 }catch(e){
  balance.textContent="Belum tersedia";
  deposits.textContent="Fitur saldo menunggu migrasi database wallet-v1.sql.";
  transactions.textContent="Fitur saldo menunggu migrasi database wallet-v1.sql.";
  console.warn("Wallet belum tersedia:",e.message);
 }
}
async function submitWalletDeposit(e){
 e.preventDefault();if(!currentUser||!supabaseClient){setWalletMessage("Silakan login terlebih dahulu.");return;}
 const amount=Number($("walletDepositAmount").value),method=$("walletDepositMethod").value;
 const sender=$("walletSenderName").value.trim(),reference=$("walletPaymentReference").value.trim();
 if(!Number.isSafeInteger(amount)||amount<10000){setWalletMessage("Minimal deposit Rp10.000.");return;}
 const button=e.submitter;button.disabled=true;button.textContent="Mengirim...";
 try{
  const r=await supabaseClient.rpc("member_create_wallet_deposit",{p_amount:amount,p_method:method,p_sender_name:sender,p_reference:reference||null,p_proof_url:null});
  if(r.error)throw r.error;
  $("walletDepositForm").reset();await loadMemberWallet();
  setWalletMessage("Pengajuan deposit tercatat dan menunggu verifikasi admin. Saldo belum bertambah.","success");
 }catch(err){setWalletMessage("Pengajuan gagal: "+err.message);}
 finally{button.disabled=false;button.textContent="Kirim pengajuan deposit";}
}
function setWalletMessage(message,type="error"){$("walletMessage").textContent=message;$("walletMessage").className="auth-message "+type;}

function openAccount(){
  setAuthMessage("");setProfileMessage("");
  $("accountDialog").showModal();
}

function setAuthMode(mode){
  authMode=mode;
  const signup=mode==="signup";
  $("accountDialogTitle").textContent=signup?"Buat akun DUKUN CHEAT":"Masuk ke akun";
  $("authIntro").textContent=signup?"Buat akun dengan email aktif. Tautan verifikasi akan dikirim ke email Anda.":"Masuk untuk melihat profil dan status keanggotaan DUKUN CHEAT.";
  document.querySelectorAll(".signup-only").forEach(el=>el.hidden=!signup);
  $("authName").required=signup;
  $("authPhone").required=signup;
  signupTermsRevealed=false;
  $("signupTermsReview").hidden=true;
  $("signupTermsConsent").hidden=true;
  $("acceptPurchaseTerms").required=false;
  $("acceptPurchaseTerms").checked=false;
  $("authSubmit").textContent=signup?"Lanjutkan":"Masuk";
  $("authPassword").autocomplete=signup?"new-password":"current-password";
  $("customerForgotLink").hidden=signup;
  $("loginModeBtn").classList.toggle("active",!signup);
  $("signupModeBtn").classList.toggle("active",signup);
  $("loginModeBtn").setAttribute("aria-pressed",String(!signup));
  $("signupModeBtn").setAttribute("aria-pressed",String(signup));
  setAuthMessage("");
}

function getReferralDeviceToken(){
  const key="novastria_device_token_v1";
  try{
    let token=localStorage.getItem(key);
    if(!token){
      token=window.crypto?.randomUUID?.()||("nva-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2));
      localStorage.setItem(key,token);
    }
    return token;
  }catch(_){
    // Private browsing/storage restrictions: anti-fraud device signal unavailable.
    return null;
  }
}

async function handleAuthSubmit(event){
  event.preventDefault();
  if(authMode==="signup"&&!signupTermsRevealed){
    const form=$("authForm");
    if(!form.reportValidity())return;
    signupTermsRevealed=true;
    $("signupTermsReview").hidden=false;
    $("signupTermsConsent").hidden=false;
    $("acceptPurchaseTerms").required=true;
    $("authSubmit").textContent="Daftar akun";
    $("signupTermsReview").scrollIntoView({behavior:"smooth",block:"nearest"});
    setAuthMessage("Baca seluruh Syarat & Ketentuan di atas, lalu centang persetujuan untuk melanjutkan.");
    return;
  }
  if(authMode==="signup"&&!$("acceptPurchaseTerms").checked){
    setAuthMessage("Anda harus menyetujui Syarat & Ketentuan Pembelian sebelum mendaftar.");
    return;
  }
  if (!supabaseClient) {
    setAuthMessage("Layanan akun belum termuat. Katalog tetap bisa digunakan; coba muat ulang halaman.");
    return;
  }
  const email=$("authEmail").value.trim(),password=$("authPassword").value,button=$("authSubmit");
  button.disabled=true;button.textContent=authMode==="signup"?"Mendaftarkan...":"Memeriksa...";
  setAuthMessage("");
  try{
    if(authMode==="signup"){
      const fullName=$("authName").value.trim(),phone=$("authPhone").value.trim(),inviteCode=$("authInviteCode").value.trim().toUpperCase();
      if(!fullName||!phone)throw new Error("Nama lengkap dan nomor WhatsApp wajib diisi.");
      const result=await supabaseClient.auth.signUp({
        email,password,
        options:{
          emailRedirectTo:window.location.origin+window.location.pathname,
          data:{full_name:fullName,phone:phone,referral_code:inviteCode||null,device_token:getReferralDeviceToken()}
        }
      });
      if(result.error)throw result.error;
      if(result.data.session){
        currentUser=result.data.user;
        await refreshMember();
        if(currentUser) setProfileMessage("Akun berhasil dibuat dan sesi sudah aktif.","success");
      }else{
        $("authForm").reset();
        setAuthMessage("Pendaftaran diterima. Buka email Anda dan klik tautan verifikasi sebelum login.","success");
      }
    }else{
      const result=await supabaseClient.auth.signInWithPassword({email,password});
      if(result.error)throw result.error;
      currentUser=result.data.user;
      await refreshMember();
      if(currentUser) setProfileMessage("Login berhasil.","success");
    }
  }catch(error){setAuthMessage(error.message||"Terjadi kesalahan. Coba kembali.");}
  finally{button.disabled=false;button.textContent=authMode==="signup"?"Daftar akun":"Masuk";}
}

async function saveProfile(){
  if(!currentUser || !supabaseClient)return;
  const full_name=$("memberName").value.trim(),phone=$("memberPhone").value.trim();
  if(!full_name||!phone){setProfileMessage("Nama dan nomor WhatsApp wajib diisi.");return;}
  const button=$("saveProfile");button.disabled=true;button.textContent="Menyimpan...";
  const result=await supabaseClient.from("profiles").update({full_name:full_name,phone:phone}).eq("id",currentUser.id);
  button.disabled=false;button.textContent="Simpan perubahan profil";
  if(result.error){setProfileMessage("Gagal menyimpan profil: "+result.error.message);return;}
  await refreshMember();setProfileMessage("Profil berhasil diperbarui.","success");
}

async function logout(){
  if (!supabaseClient) return;
  const result=await supabaseClient.auth.signOut();
  if(result.error){setProfileMessage("Gagal keluar: "+result.error.message);return;}
  currentUser=null;member=null;$("authForm").reset();$("accountDialog").close();updateMemberUI();
}

function renderOrderProductDetails(productName){
  const d=productDetails[productName];
  if(!d)return '<div class="inline-detail-body"><p class="inline-detail-empty">Informasi produk belum diisi admin.</p></div>';
  const rawStatus=String(d.operational_status||"unknown").toLowerCase();
  const status=["online","offline","unknown"].includes(rawStatus)?rawStatus:"unknown";
  const labels={online:"Online — aman digunakan",offline:"Offline — sedang maintenance, jangan ditransaksikan",unknown:"Unknown — status belum diketahui"};
  const section=(title,value)=>value?'<section class="inline-detail-section"><h4>'+title+'</h4><p>'+esc(value)+'</p></section>':'';
  return '<div class="inline-detail-body"><div class="inline-detail-status"><span class="status-led '+status+'" aria-hidden="true"></span>'+labels[status]+'</div>'+
    (d.platform?'<span class="inline-detail-platform">'+esc(d.platform)+'</span>':'')+
    section("Deskripsi produk",d.description)+section("Cara top up / instalasi",d.instructions)+section("Persyaratan perangkat",d.requirements)+section("Garansi & ketentuan",d.warranty)+section("Informasi tambahan",d.additional_info)+
    '</div>';
}

function openOrder(product){
  if(isProductMaintenance(product.product)){alert('Produk '+product.product+' sedang maintenance dan belum bisa dibeli.');return;}
  selectedOrder=product;
  $("sendOrder").hidden=false;
  $("orderCreatedCode").hidden=true;
  $("orderCreatedCode").textContent="";
  const reseller=member?.resellerActive===true,price=reseller?product.resellerPrice:product.publicPrice;
  const validPrice=Number.isSafeInteger(Number(price))&&Number(price)>0;
  $("orderTitle").textContent=product.product;
  $("orderDescription").textContent="Varian: "+product.variant+" — "+(validPrice?money(Number(price)):"Harga perlu dikonfirmasi admin")+". "+(reseller?"Jika pesanan berhasil, saldo reseller dipotong otomatis dan pesanan langsung tercatat.":"Pindai QRIS yang ditampilkan untuk membayar. Pesanan tercatat dan dapat dilacak dengan kode unik.");
  $("orderProductDetails").innerHTML=renderOrderProductDetails(product.product);
  const paymentBox=$("orderPaymentInstructions"),resellerNote=$("resellerWalletNotice");
  paymentBox.hidden=reseller||!validPrice;
  resellerNote.hidden=!reseller;
  $("sendOrder").textContent=reseller?"Potong saldo":"Buat pesanan & tampilkan QR";
  if(!reseller&&validPrice){
    const walletQris=$("walletPaymentInstructions")?.querySelector("img");
    if(walletQris)$("orderQrisImage").src=walletQris.src;
    $("orderPaymentAmount").textContent=money(Number(price));
  }
  $("orderName").value=member?.name||"";$("orderPhone").value=member?.phone||"";
  $("orderDialog").showModal();
}

async function sendOrder(){
  if(selectedOrder&&isProductMaintenance(selectedOrder.product)){alert('Produk sedang maintenance dan tidak dapat dibeli.');$('orderDialog').close();return;}
  if(!selectedOrder||!supabaseClient){alert("Layanan pesanan belum terhubung. Muat ulang halaman.");return;}
  const name=$("orderName").value.trim(),phone=$("orderPhone").value.trim(),detail=$("orderDetail").value.trim();
  if(!name||!phone){alert("Isi nama dan nomor WhatsApp.");return;}
  const reseller=member?.resellerActive===true;
  const price=reseller?selectedOrder.resellerPrice:selectedOrder.publicPrice;
  const validPrice=Number.isSafeInteger(Number(price))&&Number(price)>0;
  const button=$("sendOrder");
  // Pemotongan saldo reseller dilakukan langsung tanpa membuka tab atau jendela baru.
  button.disabled=true;button.textContent=reseller?"Memproses potongan saldo...":"Membuat pesanan...";
  try{
    let data,error;
    if(reseller){
      ({data,error}=await supabaseClient.rpc("create_reseller_order",{
        p_customer_name:name,p_customer_phone:phone,p_product:selectedOrder.product,p_variant:selectedOrder.variant,
        p_account_detail:detail||null,p_quantity:1
      }));
    }else{
      ({data,error}=await supabaseClient.rpc("create_public_order",{
        p_customer_name:name,p_customer_phone:phone,p_product:selectedOrder.product,p_variant:selectedOrder.variant,
        p_account_detail:detail||null,p_quantity:1,p_unit_price:validPrice?Number(price):0,p_payment_method:"QRIS"
      }));
    }
    if(error)throw error;
    const order=Array.isArray(data)?data[0]:data;
    const code=order?.order_code;
    if(!code)throw new Error("Kode pesanan tidak diterima dari server.");
    const serverPrice=Number(order.unit_price??price);
    const total=Number(order.total_price??serverPrice);
    $("orderCreatedCode").hidden=false;
    $("orderCreatedCode").innerHTML="<strong>Kode pesanan kamu</strong><div style='font-size:24px;font-weight:800;letter-spacing:2px;margin:8px 0'>"+esc(code)+"</div><span class='fineprint'>Simpan kode ini untuk melacak status pesanan.</span>";
    if(reseller){
      const balance=Number(order.wallet_balance);
      $("resellerWalletNotice").textContent="Pesanan berhasil dibuat. Saldo dipotong "+money(total)+". Sisa saldo: "+money(balance)+". Kode pesanan: "+code+".";
      $("resellerWalletNotice").hidden=false;
      $("sendOrder").hidden=true;
    }else{
      $("orderPaymentInstructions").hidden=false;
      $("orderPaymentAmount").textContent=money(total);
      $("orderQrisImage").alt="QRIS DUKUN CHEAT untuk pembayaran pesanan "+code;
      $("orderDescription").textContent="Pesanan tercatat. Pindai QRIS berikut dan bayar tepat "+money(total)+". Kode pesanan: "+code+". Pembayaran akan diverifikasi admin secara manual.";
      $("sendOrder").hidden=true;
    }
  }catch(error){
    console.error("Pembuatan pesanan gagal:",error);
    alert("Pesanan belum dibuat: "+(error.message||"Terjadi kesalahan")+". Periksa saldo, status reseller, dan migration checkout-wallet-v2.sql.");
  }finally{
    button.disabled=false;
    button.textContent=reseller?"Potong saldo":"Buat pesanan & tampilkan QR";
  }
}

async function trackOrder(event){
  event.preventDefault();
  const code=$("trackingCode").value.trim().toUpperCase(),phone=$("trackingPhone").value.trim(),box=$("trackingResult");
  box.hidden=false;box.textContent="Memeriksa pesanan...";
  if(!/^RKW-[0-9]{7}$/.test(code)){box.textContent="Format kode harus RKW- diikuti 7 angka.";return;}
  try{
    const {data,error}=await supabaseClient.rpc("lookup_public_order",{p_order_code:code,p_customer_phone:phone});
    if(error)throw error;
    const order=Array.isArray(data)?data[0]:data;
    if(!order){box.textContent="Pesanan tidak ditemukan. Periksa kembali kode dan nomor WhatsApp pembelian.";return;}
    const labels={pending_payment:"Menunggu pembayaran",pending_verification:"Menunggu verifikasi admin",processing:"Sedang diproses",completed:"Selesai",cancelled:"Dibatalkan"};
    const delivery=order.delivery_code?("<div class='delivery-code-panel' style='margin-top:16px;padding:16px;border:1px solid #36cfc0;border-radius:12px;background:#36cfc012'><strong>KODE SN / VOUCHER</strong><p id='deliveryCodeValue' style='font-size:20px;font-weight:700;overflow-wrap:anywhere;white-space:pre-wrap;margin:10px 0'>"+esc(order.delivery_code)+"</p><button class='btn btn-primary' id='copyDeliveryCode' type='button'>Salin kode</button></div>"):(order.status==="completed"?"<p style='margin-top:12px'>Pesanan selesai, tetapi kode belum tercatat. Hubungi admin untuk bantuan.</p>":"");
    box.innerHTML="<strong>"+esc(order.order_code)+"</strong><h3 style='margin:8px 0'>"+esc(labels[order.status]||order.status)+"</h3><p>"+esc(order.product)+" — "+esc(order.variant)+"</p><p>Jumlah: "+esc(order.quantity)+"</p><p>Total: "+money(Number(order.unit_price)*Number(order.quantity))+"</p>"+delivery+"<small>Dibuat: "+new Date(order.created_at).toLocaleString("id-ID")+"</small><br><small>Pembaruan: "+new Date(order.updated_at).toLocaleString("id-ID")+"</small>";
    const copyButton=$("copyDeliveryCode");
    if(copyButton)copyButton.addEventListener("click",async()=>{try{await navigator.clipboard.writeText(order.delivery_code);copyButton.textContent="Kode tersalin";}catch(copyError){copyButton.textContent="Gagal menyalin — salin manual";}});
  }catch(error){box.textContent="Gagal melacak pesanan: "+(error.message||"Periksa koneksi atau jalankan migration SQL terlebih dahulu.");}
}

function openJoin(type){
  if(!currentUser||!member){
    openAccount();setAuthMessage("Silakan masuk atau daftar akun terlebih dahulu untuk bergabung ke program anggota.");return;
  }
  joinType=type;
  const isReferral=type==="referral";
  $("joinTitle").textContent=isReferral?"GABUNG REFERRAL MEMBER":"Daftar Reseller Member";
  $("joinEyebrow").textContent=isReferral?"PROGRAM REFERRAL DUKUN CHEAT":"PENDAFTARAN";
  $("joinAccountNote").hidden=isReferral;
  $("joinFootnote").hidden=isReferral;
  $("requestJoin").textContent=isReferral?(member.referralActive?"REFERRAL MEMBER SUDAH AKTIF":"GABUNG SEKARANG"):"Minta instruksi pembayaran via WhatsApp";
  $("requestJoin").disabled=isReferral&&member.referralActive;
  if(isReferral){
    $("joinSummary").innerHTML=
      "<p>Dapatkan kode referral pribadi dan kesempatan memperoleh komisi dengan mengajak anggota baru.</p>"+
      "<h3>Informasi Akun</h3>"+
      "<div class='referral-account-row'><span>Akun</span><strong>"+esc(member.name||member.email)+"</strong></div>"+
      "<div class='referral-account-row'><span>Kode referral pribadi</span><strong>"+esc(member.referralCode||"Kode belum tersedia")+"</strong></div>"+
      "<div class='referral-target'><h3>Target Komisi Referral</h3><strong class='referral-target-number'>15 Anggota</strong>"+
      "<p>Komisi Referral akan terbuka setelah Anda berhasil mengundang 15 anggota langsung yang tervalidasi.</p></div>"+
      "<div class='referral-commission-grid'>"+
      "<div><strong>Komisi kotor</strong><b>Rp150.000</b></div>"+
      "<div><strong>Potongan kas operasional</strong><b>Rp50.000</b></div>"+
      "<div><strong>Komisi bersih</strong><b>Rp100.000</b></div></div>"+
      (member.referralActive?"<p class='referral-active-note'>Status Referral Member Anda sudah aktif.</p>":"");
  }else{
    const fee=100000;
    $("joinSummary").innerHTML="<strong>Biaya: "+money(fee)+"</strong><br>Reseller mendapat akses harga khusus setelah pembayaran diverifikasi. Tidak otomatis menjadi referral member.";
    $("joinAccountNote").textContent="Akun: "+(member.name||member.email)+" • Kode referral pribadi: "+(member.referralCode||"Belum tersedia");
    $("joinFootnote").textContent="Keanggotaan reseller tidak aktif sebelum pembayaran diperiksa dan diverifikasi admin.";
  }
  $("joinDialog").showModal();
}

async function requestJoin(){
  if(!member||!currentUser)return;
  const button=$("requestJoin");
  if(joinType==="referral"){
    if(member.referralActive)return;
    button.disabled=true;button.textContent="MENGAKTIFKAN...";
    try{
      const result=await supabaseClient.rpc("member_activate_referral_membership");
      if(result.error)throw result.error;
      await refreshMember();
      $("joinSummary").insertAdjacentHTML("beforeend","<p class='referral-active-note'>Referral Member berhasil diaktifkan. Kode referral pribadi Anda: <strong>"+esc(result.data?.referral_code||member?.referralCode||"")+"</strong></p>");
      button.textContent="REFERRAL MEMBER AKTIF";
      button.disabled=true;
    }catch(error){
      button.disabled=false;button.textContent="GABUNG SEKARANG";
      $("joinAccountNote").hidden=false;
      $("joinAccountNote").textContent="Aktivasi gagal: "+(error.message||"Silakan coba kembali.");
    }
    return;
  }
  const fee=100000,program="Reseller Member";
  const msg="Halo admin DUKUN CHEAT, saya ingin mendaftar "+program+".\nNama: "+member.name+"\nEmail: "+member.email+"\nNomor WhatsApp: "+member.phone+"\nKode referral pribadi: "+member.referralCode+"\nBiaya: "+money(fee)+"\nMohon instruksi pembayaran dan verifikasi.";
  window.open("https://wa.me/"+ADMIN_WA+"?text="+encodeURIComponent(msg),"_blank");
}

function setAuthMessage(message,type="error"){$("authMessage").textContent=message;$("authMessage").className="auth-message "+type;}
function setProfileMessage(message,type="error"){$("profileMessage").textContent=message;$("profileMessage").className="auth-message "+type;}


/* Informational and member sections open only when a menu link is selected. */
document.addEventListener("click",function(event){
  const link=event.target.closest('a[href^="#"]');
  if(!link)return;
  const id=decodeURIComponent(link.getAttribute("href").slice(1));
  const target=document.getElementById(id);
  if(!target||!target.classList.contains("on-demand-section"))return;
  event.preventDefault();
  document.querySelectorAll(".on-demand-section").forEach(section=>{section.hidden=section!==target;});
  target.hidden=false;
  history.replaceState(null,"","#"+id);
  target.scrollIntoView({behavior:"smooth",block:"start"});
});

init();