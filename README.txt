AEL'S PROGRESSION SYSTEM — Foundry VTT V14 / D&D 5e

INSTALAÇÃO
1. Feche o mundo e volte à tela Setup do Foundry.
2. Extraia a pasta aels-progression-system deste ZIP para Data/modules/.
3. Confirme que o caminho final é Data/modules/aels-progression-system/module.json.
4. Reinicie o Foundry.
5. No mundo, abra Manage Modules e habilite Ael's Progression System.
6. Abra Configure Settings > Module Settings > Progressão de atributos > Abrir progressão.
7. Também pode aparecer um botão Progressão no diretório de personagens.

USO
- Escolha o personagem no seletor.
- Os seis valores são lidos da ficha D&D 5e.
- Alterar o valor atual atualiza a ficha do personagem.
- XP acumulado é guardado em uma flag do próprio personagem.
- Ao atingir o custo, o atributo sobe automaticamente e o excedente permanece.
- O botão Adicionar XP facilita registrar o resultado de um treinamento.

FÓRMULA
Custo = máximo entre 100 e 100 × (atributo atual − 10).
Exemplos: 10→11 = 100 XP (custo mínimo); 11→12 = 100 XP;
12→13 = 200 XP; 18→19 = 800 XP.
O exemplo explícito 18→19 = 100×8 = 800 XP foi preservado.

IMPORTANTE
- Faça backup do mundo antes de instalar módulos.
- O ZIP é para instalação manual local; não contém URL pública de manifesto.
- O módulo foi estruturado para Foundry VTT V14 e dnd5e 5.3.x,
  mas deve ser validado no seu mundo antes de uso em campanha.
