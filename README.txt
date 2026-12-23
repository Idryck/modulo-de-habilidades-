AEL'S PROGRESSION SYSTEM — Foundry VTT V14 / D&D 5e

INSTALAÇÃO PELO FOUNDY
1. Abra Add-on Modules > Install Module.
2. Cole o Manifest URL:
   https://raw.githubusercontent.com/Idryck/modulo-de-habilidades-/main/module.json
3. Clique em Install e habilite o módulo no seu mundo.

INSTALAÇÃO MANUAL
Extraia o conteúdo do ZIP para Data/modules/aels-progression-system/.
O arquivo module.json deve ficar diretamente dentro dessa pasta.

USO
- Escolha o personagem no seletor.
- Os seis valores são lidos da ficha D&D 5e.
- Alterar o valor atual atualiza a ficha do personagem.
- XP acumulado é guardado em uma flag do próprio personagem.
- Ao atingir o custo, o atributo sobe automaticamente e o excedente permanece.
- O botão Adicionar XP facilita registrar o resultado de um treinamento.

FÓRMULA
Custo = máximo entre 100 e 100 × (atributo atual − 10).
Exemplos: 10→11 = 100 XP; 11→12 = 100 XP;
12→13 = 200 XP; 18→19 = 800 XP.

COMPATIBILIDADE
Manifesto configurado para Foundry VTT 14.365 e sistema dnd5e.
Faça backup do mundo e valide o módulo antes de usar em campanha.
