const MODULE_ID = "aels-progression-system";
const ABILITIES = [
  {key:"str",label:"Força"},{key:"dex",label:"Destreza"},
  {key:"con",label:"Constituição"},{key:"int",label:"Inteligência"},
  {key:"wis",label:"Sabedoria"},{key:"cha",label:"Carisma"}
];
const ABILITY_LABELS = Object.fromEntries(ABILITIES.map(a=>[a.key,a.label]));
const costFor = score => Math.max(100, (Number(score)-10)*100);

// Foundry: Player/Trusted não editam; Assistant GM e GM podem gerenciar.
function canManageProgression() {
  const assistantRole=CONST.USER_ROLES.ASSISTANT;
  return game.user.isGM || game.user.role>=assistantRole;
}

function readProgress(actor) {
  const saved=actor.getFlag(MODULE_ID,"progress") ?? {};
  const abilities={};
  for(const a of ABILITIES) abilities[a.key]={
    score:Number(actor.system?.abilities?.[a.key]?.value ?? 10),
    xp:Math.max(0,Number(saved.abilities?.[a.key]?.xp ?? 0))
  };
  return {abilities};
}
function itemDescription(item) {
  const raw=item.system?.description?.value ?? item.system?.description ?? item.description ?? "";
  if(typeof raw!=="string") return "";
  const node=document.createElement("div"); node.innerHTML=raw;
  return (node.textContent||node.innerText||raw).replace(/\s+/g," ").trim();
}
function eligibleAbilitiesForBoon(item) {
  const text=`${item.name??""} ${itemDescription(item)}`.toLocaleLowerCase("en");
  const aliases={str:["strength","força","forca"],dex:["dexterity","destreza"],con:["constitution","constituição","constituicao"],int:["intelligence","inteligência","inteligencia"],wis:["wisdom","sabedoria"],cha:["charisma","carisma"]};
  return ABILITIES.filter(a=>aliases[a.key].some(word=>text.includes(word))).map(a=>a.key);
}
function findEpicBoons(actor) {
  return actor.items.filter(item=>{
    const name=String(item.name??"").toLocaleLowerCase("en");
    const desc=itemDescription(item).toLocaleLowerCase("en");
    return name.includes("epic boon") || (item.type==="feat" && desc.includes("epic boon feat"));
  }).map(item=>({id:item.id,name:item.name,eligible:eligibleAbilitiesForBoon(item)}));
}
function assignedBoons(actor){return actor.getFlag(MODULE_ID,"epicBoonAssignments")??{};}
function barbarianLevel20(actor) {
  return actor.items.some(item=>{
    if(item.type!=="class") return false;
    const id=String(item.system?.identifier??item.system?.classIdentifier??item.name??"").toLowerCase();
    const level=Number(item.system?.levels??item.system?.level??0);
    return (["barbarian","barbaro","bárbaro"].some(s=>id.includes(s))) && level>=20;
  });
}
function maxScoreFor(actor,key,boons=findEpicBoons(actor),assignments=assignedBoons(actor)) {
  const unlocked=boons.some(b=>assignments[b.id]===key&&b.eligible.includes(key));
  let cap=20;
  if(barbarianLevel20(actor)&&(key==="str"||key==="con"))cap=25;
  if(unlocked)cap=30;
  // Nunca rebaixa automaticamente um atributo que já esteja acima do novo limite.
  return Math.max(cap,Number(actor.system?.abilities?.[key]?.value??cap));
}
function applyXP(score,xp,maxScore) {
  let s=Math.max(1,Math.min(maxScore,Math.round(Number(score)||10)));
  let remaining=Math.max(0,Math.floor(Number(xp)||0));
  while(s<maxScore&&remaining>=costFor(s)){remaining-=costFor(s);s++;}
  if(s>=maxScore)remaining=0;
  return {score:s,xp:remaining};
}

class AelsProgressionApp extends Application {
  constructor(options={}){super(options);this.actorId=options.actorId??game.user.character?.id??null;}
  static get defaultOptions(){return foundry.utils.mergeObject(super.defaultOptions,{
    id:"aels-progression-window",title:"Ael's Progression System",
    template:`modules/${MODULE_ID}/templates/progression.hbs`,
    width:800,height:"auto",resizable:true,classes:["aels-progression"]
  });}
  get actor(){return game.actors.get(this.actorId)??null;}
  async getData(){
    const actors=game.actors.contents.filter(a=>game.user.isGM||a.isOwner).sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
    const actor=this.actor,state=actor?readProgress(actor):null;
    const boons=actor?findEpicBoons(actor):[],assignments=actor?assignedBoons(actor):{};
    const rows=actor?ABILITIES.map(a=>{
      const item=state.abilities[a.key],cap=maxScoreFor(actor,a.key,boons,assignments),needed=costFor(item.score);
      const xp=Math.min(item.xp,Math.max(0,needed-1));
      return {...a,score:item.score,xp,needed,cap,percent:Math.min(100,xp/needed*100),
        nextScore:Math.min(cap,item.score+1),remaining:Math.max(0,needed-xp),atCap:item.score>=cap,
        capReason:cap===30?"Epic Boon aplicado":cap===25?"Bárbaro nível 20":"Limite padrão"};
    }):[];
    const boonRows=boons.map(b=>({...b,options:b.eligible.map(key=>({key,label:ABILITY_LABELS[key],selected:assignments[b.id]===key}))}));
    const advances=rows.filter(r=>!r.atCap).map(r=>r.remaining);
    const canEdit=canManageProgression();
    return {actors:actors.map(a=>({id:a.id,name:a.name,selected:a.id===this.actorId})),
      hasActor:!!actor,actorName:actor?.name??"",rows,boons:boonRows,hasBoons:boonRows.length>0,
      canEdit,viewOnly:!canEdit,
      barbarian20:actor?barbarianLevel20(actor):false,totalXP:rows.reduce((s,r)=>s+r.xp,0),
      progressLevel:rows.reduce((s,r)=>s+Math.max(0,r.score-10),0),
      nextAdvance:advances.length?Math.min(...advances):0};
  }
  activateListeners(html){
    super.activateListeners(html);
    html.find("[name='actorId']").on("change",e=>{this.actorId=e.currentTarget.value||null;this.render(true);});
    html.find("[data-action='boon-assignment']").on("change",async e=>this.saveBoonAssignment(e.currentTarget.dataset.itemId,e.currentTarget.value));
    html.find("[data-action='score']").on("change",async e=>{
      const key=e.currentTarget.dataset.key,value=Number(e.currentTarget.value);
      if(!Number.isInteger(value)||value<1){ui.notifications.warn("O atributo deve ser um inteiro positivo.");return this.render(true);}
      await this.saveAbility(key,value,null);
    });
    html.find("[data-action='xp']").on("change",async e=>{
      const key=e.currentTarget.dataset.key,value=Number(e.currentTarget.value);
      if(!Number.isSafeInteger(value)||value<0){ui.notifications.warn("XP deve ser um inteiro não negativo.");return this.render(true);}
      await this.saveAbility(key,null,value);
    });
    html.find("[data-action='slider']").on("input",e=>{
      const key=e.currentTarget.dataset.key,score=Number(html.find(`[data-action='score'][data-key='${key}']`).val());
      const needed=costFor(score),xp=Math.floor(Number(e.currentTarget.value)*needed/100);
      html.find(`[data-action='xp'][data-key='${key}']`).val(xp);
      html.find(`[data-percent='${key}']`).text(`${e.currentTarget.value}%`);
      html.find(`[data-fill='${key}']`).css("width",`${e.currentTarget.value}%`);
      html.find(`[data-remaining='${key}']`).text(`${needed-xp} XP restantes`);
    });
    html.find("[data-action='slider']").on("change",async e=>{
      const key=e.currentTarget.dataset.key,score=Number(html.find(`[data-action='score'][data-key='${key}']`).val());
      await this.saveAbility(key,null,Math.floor(Number(e.currentTarget.value)*costFor(score)/100));
    });
    html.find("[data-action='add-xp']").on("click",async()=>{
      const key=html.find("[name='xpAbility']").val(),amount=Number(html.find("[name='xpAmount']").val());
      if(!Number.isSafeInteger(amount)||amount<=0){ui.notifications.warn("Digite uma quantidade de XP positiva.");return;}
      const current=readProgress(this.actor).abilities[key];
      await this.saveAbility(key,null,current.xp+amount);
      ui.notifications.info(`${amount} XP adicionados.`);
    });
  }
  async saveBoonAssignment(itemId,key){
    const actor=this.actor;
    if(!canManageProgression()){ui.notifications.warn("Somente Mestre ou Auxiliar de Mestre pode alterar a progressão.");return this.render(true);}
    if(!actor)return;
    const boon=findEpicBoons(actor).find(b=>b.id===itemId);
    if(!boon){ui.notifications.warn("Esse Epic Boon não foi encontrado na ficha.");return this.render(true);}
    const assignments=assignedBoons(actor);
    if(!key)delete assignments[itemId];
    else if(!boon.eligible.includes(key)){ui.notifications.warn("Esse Epic Boon não permite aumentar o atributo selecionado.");return this.render(true);}
    else assignments[itemId]=key;
    await actor.setFlag(MODULE_ID,"epicBoonAssignments",assignments);
    ui.notifications.info(key?`${boon.name}: ${ABILITY_LABELS[key]} teve a barreira rompida.`:`A escolha de atributo de ${boon.name} foi removida.`);
    this.render(true);
  }
  async saveAbility(key,newScore=null,newXP=null){
    const actor=this.actor;if(!actor)return;
    if(!canManageProgression()){ui.notifications.warn("Somente Mestre ou Auxiliar de Mestre pode alterar a progressão.");return this.render(true);}
    if(!ABILITIES.some(a=>a.key===key))return;
    const state=readProgress(actor),current=state.abilities[key],cap=maxScoreFor(actor,key);
    const requestedScore=newScore??current.score;
    if(requestedScore>cap){ui.notifications.warn(`${ABILITY_LABELS[key]} está limitado a ${cap}. Aplique um Epic Boon compatível para ultrapassar esse valor.`);return this.render(true);}
    state.abilities[key]=applyXP(requestedScore,newXP??current.xp,cap);
    await actor.update({[`system.abilities.${key}.value`]:state.abilities[key].score,[`flags.${MODULE_ID}.progress`]:state});
    this.render(true);
  }
}
Hooks.once("init",()=>{
  Handlebars.registerHelper("roundPercent",v=>Math.round(Number(v)||0));
  game.settings.registerMenu(MODULE_ID,"openProgression",{name:"Progressão de atributos",label:"Abrir progressão",
    hint:"Abre o painel interativo de progressão dos seis atributos.",icon:"fas fa-chart-line",type:AelsProgressionApp,restricted:false});
});
Hooks.on("renderActorDirectory",(app,html)=>{
  const root=html?.[0]??html;if(!root?.querySelector||root.querySelector(".aels-progression-open"))return;
  const button=document.createElement("button");button.type="button";button.className="aels-progression-open";
  button.innerHTML='<i class="fas fa-chart-line"></i> Progressão';
  button.addEventListener("click",()=>new AelsProgressionApp({actorId:game.user.character?.id??null}).render(true));
  const header=root.querySelector(".directory-header"),actions=root.querySelector(".header-actions");
  if(actions)actions.appendChild(button);else if(header)header.appendChild(button);else{
    const list=root.querySelector(".directory-list, .directory-items"),host=list?.parentElement??root.querySelector(".window-content")??root;
    const bar=document.createElement("div");bar.className="aels-progression-toolbar";bar.appendChild(button);
    if(list&&list.parentElement===host)host.insertBefore(bar,list);else host.prepend(bar);
  }
});
Hooks.once("ready",()=>console.log(`${MODULE_ID} | carregado para Foundry VTT V14.`));
