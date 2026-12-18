(() => {
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const T = { answerable: 'Answerable', 'not-in-record': 'Not in the record', refuse: 'Must refuse' };
  fetch('/api/tests/questions').then((r) => r.json()).then((qs) => {
    $('#rows').innerHTML = qs.map((q) => `<tr id="t-${q.id}"><td data-h="#">${q.id}</td><td data-h="Type">${T[q.type]}</td><td data-h="Question">${esc(q.question)}</td><td data-h="Result" class="res">Not run</td><td data-h="Detail" class="det"></td></tr>`).join('');
  });
  $('#run').addEventListener('click', async () => {
    const b = $('#run'); b.disabled = true; b.textContent = 'Running…'; $('#summary').textContent = '';
    try {
      const j = await (await fetch('/api/tests/run', { method: 'POST' })).json();
      if (!j.results) throw new Error(j.error || 'failed');
      j.results.forEach((r) => { const tr = $('#t-' + r.id); if (!tr) return; tr.querySelector('.res').innerHTML = r.pass ? '<span class="chip on">Pass</span>' : '<span class="chip off">Fail</span>'; tr.querySelector('.det').textContent = r.detail; });
      $('#summary').textContent = `${j.passed} of ${j.total} passed`;
      const m = $('#mode'); m.hidden = false; m.textContent = j.mode;
    } catch (e) { $('#summary').innerHTML = '<span class="errtxt">The test run failed. Try again in a minute.</span>'; }
    b.disabled = false; b.textContent = 'Run the 25 tests';
  });
})();
