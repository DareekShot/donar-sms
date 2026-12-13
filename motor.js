// Motor del detector: mismo preprocesamiento, variables y SVM lineal que el notebook (copiado de la demo).
function crearMotor(M){
  const W='[\\p{L}\\p{N}_]', NW='[^\\p{L}\\p{N}_]';
  const B=`(?:(?<=${W})(?!${W})|(?<!${W})(?=${W}))`; // \b de Python (Unicode)
  const w=W, d='\\p{Nd}';
  const URL1=`(https?://\\S+|www\\.\\S+|${B}[a-z0-9][a-z0-9-]*(?:\\.[a-z0-9-]+)*\\.(?:${M.tlds})${B}(?:/\\S*)?)`;
  const ENLACE=new RegExp(URL1+`|(?:hxxps?|https?):/*\\S+|//\\S+|${B}(?:${w}|-)+(?:\\.(?:${w}|-)+)*\\.-?[a-z](?:${w}|-)*/\\S*`,'giu');
  const CEL=new RegExp(`(?:\\+?51[\\s-]?(?=9)|(?<!${d}))9${d}{2}[\\s-]?${d}{3}[\\s-]?${d}{3}(?!${d})`,'gu');
  const FIJO=new RegExp(`\\(?${B}0?1\\)?[\\s-]${d}{3}[\\s-]?${d}{4}${B}|${B}0?1-${d}{7}${B}`,'gu');
  const TOK=new RegExp(`urltoken|celulartoken|telefonotoken|s/|${d}+(?:[.,]${d}+)?|[a-z]+`,'gu');
  const STOP=new Set(M.stop), VOC=new Map(M.terms.map((t,i)=>[t,i]));
  const alias=M.alias.map(a=>a.replace(/[.*+?^${}()|[\]\\\/]/g,'\\$&')).join('|');
  const ENT=new RegExp(`(?<![a-z0-9])(${alias})(?![a-z0-9])`,'u');
  const norm=s=>s.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'');
  const isDig=c=>/\p{Nd}/u.test(c), isAl=c=>/\p{L}/u.test(c);
  const contar=(s,p)=>{let n=0,i=0;while((i=s.indexOf(p,i))!==-1){n++;i+=p.length}return n};
  function preprocesar(texto){
    let t=texto.replace(ENLACE,' urltoken ').replace(CEL,' celulartoken ').replace(FIJO,' telefonotoken ');
    t=norm(t); const toks=[];
    for(const m of t.matchAll(TOK)){const k=m[0]; if(STOP.has(k))continue; toks.push(k);
      if(isDig(k[0])){ if(toks.length>=2&&toks[toks.length-2]==='s/')toks.push('montotoken');
        else if(/^\p{Nd}+$/u.test(k)&&k.length>=4&&k.length<=8)toks.push('codigotoken');}}
    return toks;
  }
  function estilo(x){
    const L=[...x].length, chars=[...x]; const nd=chars.filter(isDig).length;
    const tn=norm(x); ENLACE.lastIndex=0;
    const url=new RegExp(ENLACE.source,'iu').test(x)?1:0;
    const peru=(ENT.test(tn)||tn.includes('s/')||(' '+tn).includes(' soles'))?1:0;
    let nu=0; for(const p of M.urg) nu+=contar(tn,p);
    const letras=chars.filter(isAl); const may=letras.length?letras.filter(c=>c!==c.toLowerCase()&&c===c.toUpperCase()).length/letras.length:0;
    const np_=contar(x,'!')+contar(x,'?');
    return [L, L?nd/L:0, url, peru, Math.min(nu/3,1), may, Math.min(np_/3,1)];
  }
  function puntaje(texto){
    const toks=preprocesar(texto); const tf=new Map();
    const add=g=>{if(VOC.has(g)){const i=VOC.get(g);tf.set(i,(tf.get(i)||0)+1)}};
    toks.forEach((t,i)=>{add(t); if(i+1<toks.length)add(t+' '+toks[i+1]);});
    let n2=0; const v=[]; for(const [i,c] of tf){const x=c*M.idf[i]; v.push([i,x]); n2+=x*x}
    const nn=Math.sqrt(n2)||1; let s=M.b;
    for(const [i,x] of v) s+=M.w[i]*x/nn;
    const e=estilo(texto); e.forEach((x,j)=>{ s+=M.w_est[j]*(M.max_abs[j]?x/M.max_abs[j]:x)});
    return {s, toks, e, nterm:v.length};
  }
  return {preprocesar, estilo, puntaje, riesgo:f=>100/(1+Math.exp(M.probA*f+M.probB))};
}
if(typeof module!=='undefined')module.exports={crearMotor};
