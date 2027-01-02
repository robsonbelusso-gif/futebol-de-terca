'use strict';

let selectedTeam = '🔴';
let teamViewYear = '';
let selectedTeamPosition = null;
let selectedTeamPlayer = null;
let teamPointerDrag = null;
let teamSuppressClickUntil = 0;

const teamLayouts = {
  5: [
    ['GK', 'Goleiro', 50, 87], ['D1', 'Fixo', 50, 67],
    ['M1', 'Ala esquerdo', 22, 43], ['M2', 'Ala direito', 78, 43], ['F1', 'Pivô', 50, 18]
  ],
  7: [
    ['GK', 'Goleiro', 50, 87], ['D1', 'Zagueiro', 50, 68],
    ['D2', 'Lateral esquerdo', 18, 64], ['M3', 'Lateral direito', 82, 64],
    ['M1', 'Meia esquerdo', 28, 41], ['M2', 'Meia direito', 72, 41],
    ['F1', 'Atacante', 50, 18]
  ],
  11: [
    ['GK', 'Goleiro', 50, 87], ['D1', 'Lateral esquerdo', 13, 67], ['D2', 'Zagueiro esquerdo', 38, 67],
    ['D3', 'Zagueiro direito', 62, 67], ['D4', 'Lateral direito', 87, 67],
    ['M1', 'Meia esquerdo', 20, 43], ['M2', 'Meia central', 50, 43], ['M3', 'Meia direito', 80, 43],
    ['F1', 'Ponta esquerda', 20, 18], ['F2', 'Centroavante', 50, 18], ['F3', 'Ponta direita', 80, 18]
  ]
};

function defaultTeams() {
  return [
    { id: '🔴', name: 'Vermelho', color: '#bd3a49', size: 7, lineups: {} },
    { id: '🔵', name: 'Azul', color: '#2468ab', size: 7, lineups: {} }
  ];
}

function teamRecords() { return Array.isArray(D().teams) ? D().teams : defaultTeams(); }
function teamName(id) { return teamRecords().find(team => team.id === id)?.name || (id === '🔴' ? 'Vermelho' : id === '🔵' ? 'Azul' : id); }
function teamLabel(id) { return id + ' ' + teamName(id); }
function currentTeam() { return teamRecords().find(team => team.id === selectedTeam) || teamRecords()[0]; }
function currentTeamSlots() { return teamLayouts[currentTeam().size]; }
function teamLineup(team = currentTeam()) { return team.lineups?.[String(team.size)] || {}; }
function eligibleTeamPlayers(team = currentTeam()) {
  return D().p.map((player, index) => ({ player, index })).filter(({ player }) => player.a && player.t === team.id)
    .sort((a, b) => a.player.n.localeCompare(b.player.n, 'pt-BR'));
}
function positionPlayer(key, team = currentTeam()) {
  const id = teamLineup(team)[key];
  return id ? eligibleTeamPlayers(team).find(({ player }) => player.lineupId === id) : undefined;
}
function writeTeam(id = selectedTeam) {
  D().teams ??= defaultTeams();
  return D().teams.find(team => team.id === id);
}

function selectTeam(id) {
  if (!teamRecords().some(team => team.id === id)) return;
  const nameInput = $('teamName');
  if (nameInput && nameInput.value !== nameInput.defaultValue && !confirm('Descartar o nome do time que ainda não foi salvo?')) return;
  selectedTeam = id; selectedTeamPosition = selectedTeamPlayer = null;
  render();
  $('team-choice-' + (id === '🔴' ? 'red' : 'blue'))?.focus?.({preventScroll:true});
}

function changeTeamSize(value) {
  const size = Number(value);
  if (!Object.hasOwn(teamLayouts, size)) return;
  selectedTeamPosition = selectedTeamPlayer = null;
  change(() => { writeTeam().size = size; });
}

function teamSaveName(event) {
  event.preventDefault();
  if (!canEdit()) return;
  const name = $('teamName').value.trim();
  if (!name || name.length > 48) return alert('Informe um nome de até 48 caracteres.');
  if (teamRecords().some(team => team.id !== selectedTeam && team.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) {
    return alert('Outro time já usa esse nome.');
  }
  change(() => { writeTeam().name = name; });
}

function chooseTeamPosition(key) {
  if (Date.now() < teamSuppressClickUntil) return;
  if (!canEdit() || !currentTeamSlots().some(slot => slot[0] === key)) return;
  if (selectedTeamPlayer !== null) return placeTeamPlayer(selectedTeamPlayer, key);
  selectedTeamPosition = key;
  render();
  $('teamPositionPicker')?.scrollIntoView?.({ block: 'nearest' });
  $('team-picker-heading')?.focus?.({preventScroll:true});
}

function teamPickPlayer(index) {
  if (Date.now() < teamSuppressClickUntil) return;
  if (!canEdit() || !eligibleTeamPlayers().some(row => row.index === index)) return;
  if (selectedTeamPosition) return placeTeamPlayer(index, selectedTeamPosition);
  selectedTeamPlayer = index;
  render();
  $('teamPitch')?.scrollIntoView?.({ block: 'nearest' });
  $('teamPitch')?.focus?.({preventScroll:true});
}

function newLineupId() {
  let id;
  do { id = 'lp-' + (typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)); }
  while (D().p.some(player => player.lineupId === id));
  return id;
}

function placeTeamPlayer(index, key) {
  if (!canEdit() || !Number.isInteger(index) || !currentTeamSlots().some(slot => slot[0] === key)) return;
  const player = D().p[index];
  if (!player?.a || player.t !== currentTeam().id) return;
  selectedTeamPosition = selectedTeamPlayer = null;
  change(() => {
    const team = writeTeam();
    team.lineups ??= {};
    const lineup = team.lineups[String(team.size)] ??= {};
    player.lineupId ??= newLineupId();
    const previous = Object.keys(lineup).find(slot => lineup[slot] === player.lineupId);
    const displaced = positionPlayer(key, team)?.player.lineupId;
    for (const slot of Object.keys(lineup)) if (lineup[slot] === player.lineupId) delete lineup[slot];
    if (previous && previous !== key && displaced && displaced !== player.lineupId) lineup[previous] = displaced;
    lineup[key] = player.lineupId;
  });
}

function clearTeamPosition(key) {
  if (!canEdit() || !currentTeamSlots().some(slot => slot[0] === key)) return;
  selectedTeamPosition = selectedTeamPlayer = null;
  change(() => { const team = writeTeam(); if (team.lineups?.[String(team.size)]) delete team.lineups[String(team.size)][key]; });
}

function clearTeamLineup() {
  if (!canEdit() || !confirm('Limpar a escalação de ' + currentTeam().size + ' jogadores de ' + currentTeam().name + '? Os jogadores continuam cadastrados.')) return;
  selectedTeamPosition = selectedTeamPlayer = null;
  change(() => { const team = writeTeam(); team.lineups ??= {}; team.lineups[String(team.size)] = {}; });
}

function teamPointerStart(event, index) {
  if (event.pointerType !== 'mouse' || event.button !== 0 || !canEdit()) return;
  const player = D().p[index];
  if (!player?.a || player.t !== selectedTeam) return;
  teamPointerDrag = {year:Y(),team:selectedTeam,index,name:player.n,pointerId:event.pointerId,
    x:event.clientX,y:event.clientY,source:event.currentTarget,active:false,ghost:null};
  event.currentTarget.setPointerCapture?.(event.pointerId);
}

function teamPointerMove(event) {
  const drag = teamPointerDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  if (!drag.active && Math.hypot(event.clientX - drag.x,event.clientY - drag.y) < 8) return;
  if (!drag.active) {
    drag.active = true;
    drag.ghost = document.createElement('div');
    drag.ghost.className = 'team-drag-ghost';
    drag.ghost.textContent = drag.name;
    document.body.appendChild(drag.ghost);
  }
  event.preventDefault();
  drag.ghost.style.left = event.clientX + 12 + 'px';
  drag.ghost.style.top = event.clientY + 12 + 'px';
}

function teamPointerEnd(event, cancelled = false) {
  const drag = teamPointerDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  const target = !cancelled && drag.active ? document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-team-position]') : null;
  const key = target?.getAttribute('data-team-position');
  drag.ghost?.remove();
  if (drag.source.hasPointerCapture?.(drag.pointerId)) drag.source.releasePointerCapture(drag.pointerId);
  teamPointerDrag = null;
  if (!drag.active) return;
  teamSuppressClickUntil = Date.now() + 250;
  if (key && drag.year === Y() && drag.team === selectedTeam && D().p[drag.index]?.n === drag.name) placeTeamPlayer(drag.index,key);
}

document.addEventListener?.('pointermove',teamPointerMove,{passive:false});
document.addEventListener?.('pointerup',teamPointerEnd);
document.addEventListener?.('pointercancel',event => teamPointerEnd(event,true));

function teamMovePlayer(event) {
  event.preventDefault();
  if (!canEdit()) return;
  const raw = $('teamExistingPlayer').value;
  if (raw === '' || !/^\d+$/.test(raw)) return alert('Selecione um jogador.');
  const index = Number(raw), player = D().p[index];
  if (!player?.a || player.t === selectedTeam) return;
  if (!confirm('Mover ' + player.n + ' de ' + teamName(player.t) + ' para ' + currentTeam().name + '? As mensalidades e os demais registros serão mantidos.')) return;
  selectedTeamPosition = selectedTeamPlayer = null;
  change(() => {
    if (player.lineupId) for (const team of teamRecords()) {
      for (const lineup of Object.values(team.lineups || {})) {
        for (const key of Object.keys(lineup)) if (lineup[key] === player.lineupId) delete lineup[key];
      }
    }
    player.t = selectedTeam;
  });
}

function cancelTeamSelection() {
  const origin = selectedTeamPosition !== null ? 'team-position-' + selectedTeamPosition :
    selectedTeamPlayer !== null ? 'team-player-' + selectedTeamPlayer : '';
  selectedTeamPlayer = selectedTeamPosition = null;
  render();
  if (origin) $(origin)?.focus?.();
}

function renderTeams() {
  if (teamViewYear !== Y()) { teamViewYear = Y(); selectedTeamPosition = selectedTeamPlayer = null; }
  const team = currentTeam(); selectedTeam = team.id;
  const roster = eligibleTeamPlayers(team), slots = currentTeamSlots();
  const used = new Set(slots.map(([key]) => positionPlayer(key, team)?.player.lineupId).filter(Boolean));
  const bench = roster.filter(({ player }) => !player.lineupId || !used.has(player.lineupId));
  const candidate = selectedTeamPlayer !== null ? D().p[selectedTeamPlayer] : null;
  let html = '<div class="team-tabs" role="group" aria-label="Escolher time">' + teamRecords().map(t =>
    '<button id="team-choice-' + (t.id === '🔴' ? 'red' : 'blue') + '" type="button" aria-pressed="' + (t.id === selectedTeam) + '" onclick="selectTeam(\'' + t.id + '\')">' + esc(teamLabel(t.id)) + '</button>'
  ).join('') + '</div><div class="teams-layout"><section class="card team-field-card" style="--team-color:' + team.color + '">' +
    '<div class="team-field-heading"><h2>' + esc(teamLabel(team.id)) + '</h2><label>Em campo<select aria-label="Número de jogadores em campo" onchange="changeTeamSize(this.value)">' +
    [5,7,11].map(size => '<option value="' + size + '" ' + (team.size === size ? 'selected' : '') + '>' + size + ' jogadores</option>').join('') +
    '</select></label></div><p class="team-hint">' + esc(candidate ? 'Agora toque na posição para ' + candidate.n + '.' : 'Toque numa posição e escolha o jogador. No computador, você também pode arrastar.') + '</p>' +
    '<div id="teamPitch" class="team-pitch" role="group" tabindex="-1" aria-label="Campo de ' + esc(team.name) + '"><div class="pitch-center" aria-hidden="true"></div><div class="pitch-area pitch-area-top" aria-hidden="true"></div><div class="pitch-area pitch-area-bottom" aria-hidden="true"></div>' +
    slots.map(([key,label,x,y], number) => {
      const row = positionPlayer(key,team);
      return '<button id="team-position-' + key + '" type="button" aria-pressed="' + (selectedTeamPosition === key) + '" class="pitch-position ' + (selectedTeamPosition === key ? 'selected' : '') + '" style="--slot-x:' + x + '%;--slot-y:' + y + '%" aria-label="' + esc(label + ': ' + (row?.player.n || 'Vaga')) +
        '" data-team-position="' + key + '" onclick="chooseTeamPosition(\'' + key + '\')"' +
        (row ? ' draggable="false" onpointerdown="teamPointerStart(event,' + row.index + ')"' : '') + '><span class="pitch-shirt" aria-hidden="true">' + (row ? (key === 'GK' ? '1' : String(number + 1)) : '+') +
        '</span><span class="pitch-player">' + esc(row?.player.n || 'Vaga') + '</span><span class="pitch-role">' + esc(label) + '</span></button>';
    }).join('') + '</div><div class="team-field-footer"><small>' + used.size + ' de ' + team.size + ' posições preenchidas · ' + bench.length + ' fora do campo</small><button type="button" onclick="clearTeamLineup()">Limpar escalação</button></div></section>' +
    '<aside class="team-sidebar">' + renderTeamPositionPicker() + '<section class="card"><h2>Jogadores fora do campo <small>(' + bench.length + ')</small></h2><p class="team-hint">Toque no jogador e depois numa posição.</p>' +
    '<div class="team-roster">' + (bench.length ? bench.map(({player,index}) => '<button id="team-player-' + index + '" type="button" draggable="false" onpointerdown="teamPointerStart(event,' + index + ')" onclick="teamPickPlayer(' + index + ')" aria-pressed="' + (selectedTeamPlayer === index) + '">' +
      '<span class="team-player-dot" aria-hidden="true">↗</span>' + esc(player.n) + '</button>').join('') : !roster.length ? '<p class="team-hint">Nenhum jogador ativo neste time. '+(!D().p.length?'Cadastre o primeiro jogador para montar a escalação.':'Escolha um jogador na lista de jogadores ou na opção Trazer jogador.')+'</p><button type="button" onclick="selectTab(\'Jogadores\')">Ir para Jogadores</button>' : '<p class="team-hint">Todos os jogadores ativos do time estão no campo.</p>') + '</div>' +
    (candidate ? '<button type="button" class="team-cancel" onclick="cancelTeamSelection()">Cancelar seleção</button>' : '') + '</section>' +
    '<section class="card"><h2>Editar time</h2><form class="team-edit-form" onsubmit="teamSaveName(event)"><label>Nome do time<input id="teamName" maxlength="48" required value="' + esc(team.name) + '"></label><button type="submit">Salvar nome</button></form><p class="team-hint">Nome e escalação deste exercício (' + Y() + ').</p></section>' +
    '<section class="card"><h2>Trazer jogador para este time</h2><form class="team-edit-form" onsubmit="teamMovePlayer(event)"><label>Jogador já cadastrado<select id="teamExistingPlayer"><option value="">Selecione</option>' +
    D().p.map((player,index) => ({player,index})).filter(({player}) => player.a && player.t !== selectedTeam).sort((a,b) => a.player.n.localeCompare(b.player.n,'pt-BR'))
      .map(({player,index}) => '<option value="' + index + '">' + esc(player.n + ' · ' + teamName(player.t)) + '</option>').join('') +
    '</select></label><button type="submit">Mover para ' + esc(team.name) + '</button></form><p class="team-hint">Para um novo cadastro, use a aba Jogadores.</p></section></aside></div>';
  return html;
}

function renderTeamPositionPicker() {
  const slot = currentTeamSlots().find(([key]) => key === selectedTeamPosition);
  if (!slot) return '';
  const lineup = teamLineup();
  return '<section id="teamPositionPicker" class="card team-position-picker" aria-labelledby="team-picker-heading"><h2 id="team-picker-heading" tabindex="-1">' + esc(slot[1]) + '</h2><p class="team-hint">Escolha um jogador ativo do time. Quem já está no campo troca de posição.</p><div class="team-roster">' +
    eligibleTeamPlayers().map(({player,index}) => {
      const currentSlot = player.lineupId ? currentTeamSlots().find(([key]) => lineup[key] === player.lineupId) : undefined;
      return '<button type="button" onclick="teamPickPlayer(' + index + ')"><span>' + esc(player.n) + '</span><small>' + esc(currentSlot?.[1] || 'Fora do campo') + '</small></button>';
    }).join('') + '</div><div class="team-picker-actions"><button type="button" onclick="clearTeamPosition(\'' + slot[0] + '\')">Deixar vaga</button><button type="button" onclick="cancelTeamSelection()">Cancelar</button></div></section>';
}

function validateTeams(data) {
  for (const year of ['2026','2027']) {
    const d = data[year];
    const ids = d.p.filter(player => player.lineupId !== undefined).map(player => player.lineupId);
    if (ids.some(id => typeof id !== 'string' || !/^lp-[a-z0-9-]{5,80}$/.test(id)) || new Set(ids).size !== ids.length) throw Error('Identificadores de escalação inválidos.');
    if (d.teams === undefined) continue;
    if (!Array.isArray(d.teams) || d.teams.length !== 2 || !['🔴','🔵'].every(id => d.teams.some(team => team.id === id))) throw Error('Times inválidos.');
    for (const team of d.teams) {
      if (typeof team.name !== 'string' || !team.name.trim() || team.name.length > 48 || !/^#[0-9a-f]{6}$/i.test(team.color) || !Number.isInteger(team.size) || !Object.hasOwn(teamLayouts,team.size) ||
          !team.lineups || typeof team.lineups !== 'object' || Array.isArray(team.lineups)) throw Error('Configuração de time inválida.');
      for (const [size,lineup] of Object.entries(team.lineups)) {
        if (!Object.hasOwn(teamLayouts,size) || !lineup || typeof lineup !== 'object' || Array.isArray(lineup)) throw Error('Escalação inválida.');
        const values = Object.values(lineup);
        if (new Set(values).size !== values.length || Object.entries(lineup).some(([key,id]) => !teamLayouts[size].some(slot => slot[0] === key) || typeof id !== 'string' || !/^lp-[a-z0-9-]{5,80}$/.test(id))) throw Error('Posições inválidas.');
      }
    }
  }
}
