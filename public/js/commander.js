import { AUTO_TIME, CAPACITIES, COMMAND, WEATHER, matchWeatherAt } from '../../shared/commander.js';
import { DAYS } from '../../shared/weather.js';
import { LEVELS } from '../../shared/squad.js';

export function commanderPanel(root, client) {
  const find = (id) => root.querySelector('#' + id);
  const title = find('commanderName'), status = find('commanderVote');
  const weather = find('matchWeather'), hour = find('matchHour'), players = find('matchPlayers'), day = find('matchDay');
  const difficulty = find('matchDifficulty'), bots = find('matchBots');
  const automatic = find('matchAuto'), clock = find('matchClock'), botStatus = find('matchBotsState');
  const candidate = find('commanderCandidate'), request = find('requestCommand'), transfer = find('transferCommand');
  const propose = find('proposeCommand'), vote = find('voteCommand'), withdraw = find('withdrawVote');
  const options = (select, list) => select.replaceChildren(...list.map(([name, value]) => new Option(name, value)));
  options(weather, WEATHER.map((kind, i) => [kind ? kind[0].toUpperCase() + kind.slice(1) : 'Automatic', i]));
  let level = 1;
  const levels = LEVELS.map((name, i) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = name;
    button.onclick = () => { level = i; showLevel(); };
    difficulty.append(button);
    return button;
  });
  const showLevel = () => {
    for (const [i, button] of levels.entries()) {
      button.disabled = bots.disabled || !bots.checked;
      button.setAttribute('aria-pressed', String(i === level));
    }
  };
  options(day, DAYS.map((n) => [`${n} minutes`, n]));
  options(players, CAPACITIES.map((n) => [String(n), n]));
  players.onchange = () => {
    if (players.selectedOptions[0]?.disabled) players.value = client.commander.capacity;
  };
  const showTime = () => {
    const minute = hour.valueAsNumber;
    const time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
    if (clock.value !== time) {
      clock.value = time;
      hour.setAttribute('aria-valuetext', time);
    }
  };
  hour.oninput = () => { automatic.checked = false; showTime(); };
  const showBots = () => {
    botStatus.textContent = bots.checked ? 'On' : 'Off';
    showLevel();
  };
  bots.onchange = showBots;

  find('applyMatch').onclick = () => client.command(COMMAND.OPTIONS, +weather.value, {
    level, bots: bots.checked, capacity: +players.value,
    minute: automatic.checked ? AUTO_TIME : hour.valueAsNumber, day: +day.value,
  });
  request.onclick = () => client.command(request.dataset.requested === 'yes' ? COMMAND.CANCEL : COMMAND.REQUEST);
  transfer.onclick = () => client.command(COMMAND.TRANSFER, +candidate.value);
  propose.onclick = () => client.command(COMMAND.PROPOSE, +candidate.value);
  vote.onclick = () => client.command(COMMAND.VOTE, 1);
  withdraw.onclick = () => client.command(COMMAND.VOTE, 0);

  function tick() {
    const s = client.commander;
    if (!s || root.hidden) return;
    const now = client.net.serverTick(), canVote = s.leader !== client.id;
    if (automatic.checked) {
      const current = matchWeatherAt(now * client.net.tickMs / 1000, s);
      const minute = Math.floor(current.hour * 60);
      if (hour.valueAsNumber !== minute) { hour.value = minute; showTime(); }
    }
    propose.disabled = !canVote || !!s.candidate || s.people.length < 3 || !candidate.value || now < s.nextVote;
    if (s.candidate) {
      const remaining = Math.max(0, Math.ceil((s.until - now) * client.net.tickMs / 1000));
      const name = s.people.find((p) => p.id === s.candidate)?.name;
      const text = `Replace the commander with ${name}? ${s.yes} of ${s.needed} votes needed · ${remaining}s`;
      if (status.textContent !== text) status.textContent = text;
    } else {
      const text = s.people.length < 3 ? 'Replacement votes require three players.' :
        now < s.nextVote ? 'A new vote will be available shortly.' : '';
      if (status.textContent !== text) status.textContent = text;
    }
  }

  return {
    tick,
    update(s) {
      const leader = s.leader === client.id, me = s.people.find((p) => p.id === client.id);
      title.textContent = leader ? 'You are the Game Commander.' :
        `Game Commander · ${s.people.find((p) => p.id === s.leader)?.name || 'Waiting for players'}`;
      weather.value = s.weather;
      automatic.checked = s.minute === AUTO_TIME;
      if (!automatic.checked) hour.value = s.minute;
      showTime();
      day.value = s.day;
      players.value = s.capacity;
      level = s.level;
      bots.checked = s.bots;
      for (const option of players.options) option.disabled = Number(option.value) < s.occupied;
      find('applyMatch').hidden = !leader;
      weather.disabled = hour.disabled = automatic.disabled = day.disabled = players.disabled = !leader;
      bots.disabled = !leader || !s.battle;
      showBots();
      request.hidden = leader;
      request.dataset.requested = me?.flags & 1 ? 'yes' : 'no';
      request.textContent = me?.flags & 1 ? 'Cancel request' : 'Request command';
      const eligible = s.people.filter((p) => p.id !== s.leader && (!leader || p.flags & 1));
      const previous = candidate.value;
      options(candidate, eligible.map((p) => [p.name, p.id]));
      if (eligible.some((p) => String(p.id) === previous)) candidate.value = previous;
      candidate.hidden = !eligible.length;
      find('candidateLabel').hidden = candidate.hidden;
      transfer.hidden = !leader || !eligible.length;
      propose.hidden = leader;
      vote.hidden = withdraw.hidden = leader || !s.candidate;
      vote.disabled = !!(me?.flags & 2);
      withdraw.disabled = !vote.disabled;
      tick();
    },
  };
}
