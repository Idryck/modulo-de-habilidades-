const MODULE_ID = "aels-progression-system";
const ABILITIES = [
  {key:"str",label:"Força"},{key:"dex",label:"Destreza"},
  {key:"con",label:"Constituição"},{key:"int",label:"Inteligência"},
  {key:"wis",label:"Sabedoria"},{key:"cha",label:"Carisma"}
];

// Regra combinada: 18 -> 19 custa 800 XP.
// O primeiro avanço (10 -> 11) tem custo mínimo de 100 XP.
const costFor = score => Math.max(100, (Number(score)-10)*100);

function readProgress(actor) {
  const saved = actor.getFlag(MODULE_ID,"progress") ?? {};
  const abilities = {};
  for (const a of ABILITIES) {
    abilities[a.key] = {
      score: Number(actor.system?.abilities?.[a.key]?.value ?? 10),
      xp: Math.max(0, Number(saved.abilities?.[a.key]?.xp ?? 0))
    };
  }
  return {abilities};
}

function applyXP(score,xp) {
  let s=Math.max(1,Math.min(100,Math.round(Number(score)||10)));
  let remaining=Math.max(0,Math.floor(Number(xp)||0));
  while(s<100 && remaining>=costFor(s)) {
    remaining-=costFor(s);
    s++;
  }
  if(s>=100) remaining=0;
  return {score:s,xp:remaining};
}

class AelsProgressionApp extends Application {
  constructor(options={}) {
    super(options);
    this.actorId=options.actorId ?? game.user.character?.id ?? null;
  }
  static get defaultOptions() {
    return foundry.utils.mergeObject(super.defaultOptions,{
      id:"aels-progression-window",
      title:"Ael's Progression System",
      template:`modules/${MODULE_ID}/templates/progression.hbs`,
      width:760,height:"auto",resizable:true,
      classes:["aels-progression"]
    });
  }
  get actor(){ return game.actors.get(this.actorId) ?? null; }

  async getData() {
    const actors=game.actors.contents
      .filter(a=>game.user.isGM || a.isOwner)
      .sort((a,b)=>a.name.localeCompare(b.name,"pt-BR"));
    const actor=this.actor;
    const state=actor?readProgress(actor):null;
    const rows=actor?ABILITIES.map(a=>{
      const item=state.abilities[a.key],needed=costFor(item.score);
      const xp=Math.min(item.xp,needed-1);
      return {...a,score:item.score,xp,needed,
        percent:Math.min(100,xp/needed*100),
        nextScore:Math.min(100,item.score+1),
        remaining:Math.max(0,needed-xp)};
    }):[];
    return {
      actors:actors.map(a=>({id:a.id,name:a.name,selected:a.id===this.actorId})),
      hasActor:!!actor,actorName:actor?.name??"",rows,
      totalXP:rows.reduce((s,r)=>s+r.xp,0),
      progressLevel:rows.reduce((s,r)=>s+Math.max(0,r.score-10),0),
      nextAdvance:rows.length?Math.min(...rows.map(r=>r.remaining)):0
    };
  }

  activateListeners(html) {
    super.activateListeners(html);
    html.find("[name='actorId']").on("change",e=>{
      this.actorId=e.currentTarget.value||null;
      this.render(true);
    });
    html.find("[data-action='score']").on("change",async e=>{
      const key=e.currentTarget.dataset.key, value=Number(e.currentTarget.value);
      if(!Number.isInteger(value)||value<1||value>100){
        ui.notifications.warn("O atributo deve ser um inteiro entre 1 e 100.");
        return this.render(true);
      }
      await this.saveAbility(key,value,null);
    });
    html.find("[data-action='xp']").on("change",async e=>{
      const key=e.currentTarget.dataset.key,value=Number(e.currentTarget.value);
      if(!Number.isSafeInteger(value)||value<0){
        ui.notifications.warn("XP deve ser um inteiro não negativo.");
        return this.render(true);
      }
      await this.saveAbility(key,null,value);
    });
    html.find("[data-action='slider']").on("input",e=>{
      const key=e.currentTarget.dataset.key;
      const score=Number(html.find(`[data-action='score'][data-key='${key}']`).val());
      const needed=costFor(score),xp=Math.floor(Number(e.currentTarget.value)*needed/100);
      html.find(`[data-action='xp'][data-key='${key}']`).val(xp);
      html.find(`[data-percent='${key}']`).text(`${e.currentTarget.value}%`);
      html.find(`[data-fill='${key}']`).css("width",`${e.currentTarget.value}%`);
      html.find(`[data-remaining='${key}']`).text(`${needed-xp} XP restantes`);
    });
    html.find("[data-action='slider']").on("change",async e=>{
      const key=e.currentTarget.dataset.key;
      const score=Number(html.find(`[data-action='score'][data-key='${key}']`).val());
      const xp=Math.floor(Number(e.currentTarget.value)*costFor(score)/100);
      await this.saveAbility(key,null,xp);
    });
    html.find("[data-action='add-xp']").on("click",async()=>{
      const key=html.find("[name='xpAbility']").val();
      const amount=Number(html.find("[name='xpAmount']").val());
      if(!Number.isSafeInteger(amount)||amount<=0){
        ui.notifications.warn("Digite uma quantidade de XP positiva.");
        return;
      }
      const current=readProgress(this.actor).abilities[key];
      await this.saveAbility(key,null,current.xp+amount);
      ui.notifications.info(`${amount} XP adicionados.`);
    });
  }

  async saveAbility(key,newScore=null,newXP=null) {
    const actor=this.actor;
    if(!actor)return;
    if(!game.user.isGM&&!actor.isOwner){
      ui.notifications.error("Você não tem permissão para editar este personagem.");
      return;
    }
    const state=readProgress(actor);
    const current=state.abilities[key];
    const result=applyXP(newScore??current.score,newXP??current.xp);
    state.abilities[key]=result;
    await actor.update({
      [`system.abilities.${key}.value`]:result.score,
      [`flags.${MODULE_ID}.progress`]:state
    });
    this.render(true);
  }
}

Hooks.once("init",()=>{
  Handlebars.registerHelper("roundPercent",v=>Math.round(Number(v)||0));
  game.settings.registerMenu(MODULE_ID,"openProgression",{
    name:"Progressão de atributos",
    label:"Abrir progressão",
    hint:"Abre o painel interativo de progressão dos seis atributos.",
    icon:"fas fa-chart-line",
    type:AelsProgressionApp,
    restricted:false
  });
});

Hooks.on("renderActorDirectory",(app,html)=>{
  // Foundry V14 pode entregar o elemento DOM ou um wrapper jQuery.
  const root=html?.[0] ?? html;
  if(!root?.querySelector || root.querySelector(".aels-progression-open")) return;

  const button=document.createElement("button");
  button.type="button";
  button.className="aels-progression-open";
  button.innerHTML='<i class="fas fa-chart-line"></i> Progressão';
  button.addEventListener("click",()=>{
    const actorId=game.user.character?.id ?? null;
    new AelsProgressionApp({actorId}).render(true);
  });

  // Tenta a barra nativa do diretório; se o tema a alterar, cria uma
  // pequena faixa própria antes da lista de atores.
  const header=root.querySelector(".directory-header");
  const actions=root.querySelector(".header-actions");
  if(actions) {
    actions.appendChild(button);
  } else if(header) {
    header.appendChild(button);
  } else {
    const list=root.querySelector(".directory-list, .directory-items");
    const host=list?.parentElement ?? root.querySelector(".window-content") ?? root;
    const bar=document.createElement("div");
    bar.className="aels-progression-toolbar";
    bar.appendChild(button);
    if(list && list.parentElement===host) host.insertBefore(bar,list);
    else host.prepend(bar);
  }
});

Hooks.once("ready",()=>{
  console.log(`${MODULE_ID} | carregado para Foundry VTT V14.`);
});
