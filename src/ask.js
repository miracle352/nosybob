// One move: hands it to the open browser on this computer and prints the answer.
const until = Date.now() + 30_000;
for (;;)
  try {
    console.log(
      await (await fetch(`http://127.0.0.1:${process.env.NB_PORT ?? 7070}`, { method: 'POST', body: process.argv[2] })).text(),
    );
    break;
  } catch (e) {
    if (e.cause?.code !== 'ECONNREFUSED' || Date.now() > until) {
      console.log(JSON.stringify({ error: `browser is not running (${e.cause?.code ?? e.message})` }));
      break;
    }
    await new Promise(r => setTimeout(r, 300));
  }
