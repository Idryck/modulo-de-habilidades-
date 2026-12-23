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
  // Alguns Epic Boons permitem escolher qualquer atributo, sem citar STR/DEX/etc.
  const anyAbilityPatterns=[
    /one ability score of your choice/,
    /any ability score/,
    /an ability score of your choice/,
    /increase (?:one|any) ability score/,
    /ability score of your choice/
  ];
  if(anyAbilityPatterns.some(pattern=>pattern.test(text)))return ABILITIES.map(a=>a.key);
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
  constructor(options={}){super(options);this.actorId=options.actorId??game.user.character?.id??null;this.historyPage=0;}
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
    const macros=game.settings.get(MODULE_ID,"trainingMacros")??[];
    const allHistory=(game.settings.get(MODULE_ID,"trainingHistory")??[]).slice().reverse();
    const historyPageSize=20;
    const historyPageCount=Math.max(1,Math.ceil(allHistory.length/historyPageSize));
    this.historyPage=Math.max(0,Math.min(this.historyPage,historyPageCount-1));
    const history=allHistory.slice(this.historyPage*historyPageSize,(this.historyPage+1)*historyPageSize);
    return {actors:actors.map(a=>({id:a.id,name:a.name,selected:a.id===this.actorId})),
      hasActor:!!actor,actorName:actor?.name??"",rows,boons:boonRows,hasBoons:boonRows.length>0,
      canEdit,viewOnly:!canEdit,
      macros:macros.map(m=>({...m,awards:ABILITIES.filter(a=>Number(m.awards?.[a.key]??0)>0).map(a=>({label:a.label,xp:Number(m.awards[a.key])})),isMulti:ABILITIES.filter(a=>Number(m.awards?.[a.key]??0)>0).length>1})),
      hasMacros:macros.length>0,
      history:history.map(h=>({...h,when:new Date(h.timestamp).toLocaleString("pt-BR")})),
      hasHistory:allHistory.length>0,historyPage:this.historyPage,historyPageCount,historyTotal:allHistory.length,
      historyHasPrevious:this.historyPage>0,historyHasNext:this.historyPage<historyPageCount-1,
      barbarian20:actor?barbarianLevel20(actor):false,totalXP:rows.reduce((s,r)=>s+r.xp,0),
      progressLevel:rows.reduce((s,r)=>s+Math.max(0,r.score-10),0),
      nextAdvance:advances.length?Math.min(...advances):0};
  }
  activateListeners(html){
    super.activateListeners(html);
    html.find("[name='actorId']").on("change",e=>{this.actorId=e.currentTarget.value||null;this.render(true);});
    html.find("[data-action='boon-assignment']").on("change",async e=>this.saveBoonAssignment(e.currentTarget.dataset.itemId,e.currentTarget.value));
    html.find("[data-action='save-training-macro']").on("click",async()=>this.saveTrainingMacro(html));
    html.find("[data-action='reset-training-form']").on("click",()=>this.resetTrainingForm(html));
    html.find("[data-action='edit-training-macro']").on("click",e=>this.editTrainingMacro(html,e.currentTarget.dataset.macroId));
    html.find("[data-action='delete-training-macro']").on("click",async e=>this.deleteTrainingMacro(e.currentTarget.dataset.macroId));
    html.find("[data-action='run-training-macro']").on("click",async e=>this.runTrainingMacro(e.currentTarget.dataset.macroId));
    html.find("[data-action='history-previous']").on("click",()=>{if(this.historyPage>0){this.historyPage--;this.render(true);}});
    html.find("[data-action='history-next']").on("click",()=>{this.historyPage++;this.render(true);});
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
  async saveTrainingMacro(html){
    if(!canManageProgression()){ui.notifications.warn("Somente Mestre ou Auxiliar de Mestre pode gerenciar atividades.");return;}
    const name=String(html.find("[name='trainingMacroName']").val()??"").trim();
    const description=String(html.find("[name='trainingMacroDescription']").val()??"").trim();
    const id=String(html.find("[name='trainingMacroId']").val()??"");
    const awards={};
    for(const a of ABILITIES){
      const value=Number(html.find(`[name='macroXP_${a.key}']`).val()??0);
      if(!Number.isSafeInteger(value)||value<0){ui.notifications.warn("Os valores de XP devem ser números inteiros iguais ou maiores que zero.");return;}
      if(value>0)awards[a.key]=value;
    }
    if(!name){ui.notifications.warn("Informe um nome para a atividade.");return;}
    if(!Object.keys(awards).length){ui.notifications.warn("Informe XP para pelo menos um atributo.");return;}
    const macros=game.settings.get(MODULE_ID,"trainingMacros")??[];
    const macro={id:id||foundry.utils.randomID(),name,description,awards,updatedAt:Date.now()};
    const index=macros.findIndex(m=>m.id===id);
    if(index>=0)macros[index]=macro;else macros.push(macro);
    await game.settings.set(MODULE_ID,"trainingMacros",macros);
    this.resetTrainingForm(html);
    ui.notifications.info(index>=0?"Atividade atualizada.":"Atividade cadastrada.");
    this.render(true);
  }
  resetTrainingForm(html){
    html.find("[name='trainingMacroId']").val("");
    html.find("[name='trainingMacroName']").val("");
    html.find("[name='trainingMacroDescription']").val("");
    for(const a of ABILITIES)html.find(`[name='macroXP_${a.key}']`).val(0);
    html.find("[data-macro-form-title]").text("Cadastrar atividade");
    html.find("[data-action='save-training-macro']").text("Cadastrar atividade");
  }
  editTrainingMacro(html,id){
    if(!canManageProgression())return;
    const macro=(game.settings.get(MODULE_ID,"trainingMacros")??[]).find(m=>m.id===id);
    if(!macro)return;
    html.find("[name='trainingMacroId']").val(macro.id);
    html.find("[name='trainingMacroName']").val(macro.name);
    html.find("[name='trainingMacroDescription']").val(macro.description??"");
    for(const a of ABILITIES)html.find(`[name='macroXP_${a.key}']`).val(macro.awards?.[a.key]??0);
    html.find("[data-macro-form-title]").text("Editar atividade");
    html.find("[data-action='save-training-macro']").text("Salvar alterações");
    html.find("[name='trainingMacroName']")[0]?.scrollIntoView({behavior:"smooth",block:"center"});
  }
  async deleteTrainingMacro(id){
    if(!canManageProgression())return;
    const macros=(game.settings.get(MODULE_ID,"trainingMacros")??[]).filter(m=>m.id!==id);
    await game.settings.set(MODULE_ID,"trainingMacros",macros);
    ui.notifications.info("Atividade excluída.");
    this.render(true);
  }
  async runTrainingMacro(id){
    if(!canManageProgression()){ui.notifications.warn("Somente Mestre ou Auxiliar de Mestre pode executar atividades.");return;}
    const actor=this.actor;
    if(!actor){ui.notifications.warn("Selecione um personagem antes de executar a atividade.");return;}
    const macro=(game.settings.get(MODULE_ID,"trainingMacros")??[]).find(m=>m.id===id);
    if(!macro)return;
    const state=readProgress(actor),caps={};
    const applied=[];
    for(const a of ABILITIES){
      const amount=Number(macro.awards?.[a.key]??0);
      if(!Number.isSafeInteger(amount)||amount<=0)continue;
      const current=state.abilities[a.key];
      const cap=maxScoreFor(actor,a.key);
      const result=applyXP(current.score,current.xp+amount,cap);
      state.abilities[a.key]=result;
      applied.push({key:a.key,label:a.label,xp:amount,scoreBefore:current.score,scoreAfter:result.score});
    }
    if(!applied.length){ui.notifications.warn("Esta atividade não possui XP configurado.");return;}
    await actor.update({
      ...Object.fromEntries(ABILITIES.map(a=>[`system.abilities.${a.key}.value`,state.abilities[a.key].score])),
      [`flags.${MODULE_ID}.progress`]:state
    });
    const history=game.settings.get(MODULE_ID,"trainingHistory")??[];
    history.push({id:foundry.utils.randomID(),timestamp:Date.now(),actorId:actor.id,actorName:actor.name,macroId:macro.id,macroName:macro.name,awards:applied,userId:game.user.id,userName:game.user.name});
    await game.settings.set(MODULE_ID,"trainingHistory",history.slice(-500));
    this.historyPage=0;
    ui.notifications.info(`${macro.name} aplicada a ${actor.name}: ${applied.map(a=>`+${a.xp} XP ${a.label}`).join(", ")}.`);
    this.render(true);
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
  game.settings.register(MODULE_ID,"trainingMacros",{name:"Atividades de treinamento",scope:"world",config:false,type:Array,default:[]});
  game.settings.register(MODULE_ID,"trainingHistory",{name:"Histórico de treinamento",scope:"world",config:false,type:Array,default:[]});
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
