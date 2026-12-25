(() => {
  'use strict';
  const fragment=location.hash;
  const incoming=fragment.startsWith('#unlock=') ? fragment.slice(8) : '';
  if(incoming)history.replaceState(null,'',location.pathname);
  const $=id=>document.getElementById(id);
  const wait=$('wait'),form=$('unlock'),input=$('secret'),retry=$('reload');
  const label=$('state'),msg=$('message');
  let busy=false, store;
  function lock(description, offline=false){
    busy=false; wait.hidden=true; form.hidden=offline; retry.hidden=!offline;
    label.textContent=offline?'暂时无法打开':'解锁 Cortex';
    msg.textContent=description;
  }
  function storage(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open('cortex-pocket-v1',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('device');
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>resolve(req.result);
    });
  }
  function saved(action,value){
    return new Promise((resolve,reject)=>{
      const tx=store.transaction('device',action==='get'?'readonly':'readwrite');
      const s=tx.objectStore('device');
      const request=action==='set'?s.put(value,'unlock'):action==='clear'?s.delete('unlock'):s.get('unlock');
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  }
  async function importKey(raw){
    const code=raw.trim().split('#unlock=').at(-1);
    if(!/^[A-Za-z0-9_-]{43}$/.test(code))throw Error('Invalid key');
    const bytes=Uint8Array.from(atob(code.replaceAll('-','+').replaceAll('_','/')+'='),x=>x.charCodeAt(0));
    return crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
  }
  const caching=(async()=>{
    if(!('serviceWorker' in navigator))return false;
    try{
      await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
      await navigator.serviceWorker.ready;
      return !!(await caches.match(new URL('pocket.bin',location.href).href));
    }catch{return false;}
  })();
  async function run(raw){
    if(busy)return;
    busy=true;
    wait.hidden=false;form.hidden=retry.hidden=true;
    input.value='';
    if(!window.crypto?.subtle||!window.DecompressionStream){
      lock('请使用新版 Safari 或 Chrome，并通过 HTTPS 打开。',true);return;
    }
    let key;
    try{
      if(raw)key=await importKey(raw);
      else if(store)key=await saved('get');
    }catch{lock('解锁码格式不正确，请重新扫描你的私人二维码。');return;}
    if(!key){lock('首次使用请扫描你的私人二维码，或在下方粘贴解锁码。');return;}
    label.textContent='正在解锁';
    msg.textContent='正在读取本机的复习资料…';
    let bytes;
    try{
      const response=await fetch('./pocket.bin',{cache:'no-store'});
      if(!response.ok)throw Error();
      bytes=new Uint8Array(await response.arrayBuffer());
      if(bytes.length<1000)throw Error();
    }catch{
      lock('未能读取加密文件。请联网后再次打开专用链接。',true);return;
    }
    let plaintext;
    try{
      plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12)},key,bytes.slice(12));
    }catch{lock('解锁失败。请确认下载完整，并重新扫描你的私人二维码。');return;}
    try{
      const stream=new Blob([plaintext]).stream().pipeThrough(new DecompressionStream('gzip'));
      const html=await new Response(stream).text();
      const app=new DOMParser().parseFromString(html,'text/html');
      const source=app.querySelector('script[type="module"]')?.textContent;
      if(!source||!app.getElementById('offline-roadmap'))throw Error('Invalid bundle');
      let remembered=!!store;
      if(store&&raw){try{await saved('set',key);}catch{remembered=false;}}
      const status=await Promise.race([caching,new Promise(resolve=>setTimeout(()=>resolve(false),3500))]);
      document.title='Cortex Interview';
      $('vault-style').remove();
      document.head.append(app.querySelector('style'));
      document.body.replaceChildren(app.getElementById('root'),...app.querySelectorAll('script[type="application/json"]'));
      const code=document.createElement('script');
      code.type='module';code.textContent=source;document.body.append(code);
      const offline=()=>status?'已缓存，可离线打开。':'离线缓存尚未就绪，请保持联网。';
      const notice=()=>{
        const settings=document.querySelector('.settings-view');
        if(!settings||settings.querySelector('.lock-card'))return;
        const section=document.createElement('div');
        section.className='settings-card lock-card';
        const title=document.createElement('h2');title.textContent='本机访问';
        const p=document.createElement('p');
        p.textContent=offline()+(remembered?'锁定后需重新扫码，练习进度会保留。':'浏览器无法记住解锁码，下次需重新扫码。');
        const button=document.createElement('button');button.textContent='锁定此设备';
        button.onclick=async()=>{
          try{if(store)await saved('clear');location.replace(location.pathname);location.reload();}
          catch{p.textContent='未能清除本机解锁记录。';}
        };
        section.append(title,p,button);settings.append(section);
        if(!status)caching.then(ok=>{if(ok)p.textContent=p.textContent.replace(offline(),'已缓存，可离线打开。')});
      };
      new MutationObserver(notice).observe($('root'),{childList:true,subtree:true});
      if(raw){
        const banner=document.createElement('div');
        banner.setAttribute('role','status');
        banner.textContent=remembered?offline():'本次已解锁，下次需重新扫码。';
        banner.style.cssText='position:fixed;z-index:50000;bottom:calc(84px + env(safe-area-inset-bottom));background:#153d42;color:white;left:50%;transform:translateX(-50%);width:max-content;max-width:90%;border-radius:12px;font-size:14px;padding:12px 18px;box-shadow:0 5px 24px #132c3326;pointer-events:none';
        document.body.append(banner);setTimeout(()=>banner.remove(),3800);
      }
    }catch{lock('文件无法加载，请联网后重试。',true);}
  }
  form.addEventListener('submit',e=>{e.preventDefault();run(input.value)});
  retry.onclick=()=>location.reload();
  window.addEventListener('hashchange',()=>{
    if(location.hash.startsWith('#unlock='))location.reload();
  });
  storage().catch(()=>null).then(db=>{store=db;run(incoming)});
})();
