// What Alice and Bob teach each other during a run. Kept in Pinecone, so tomorrow's run starts where this one ended.
// open: learned on a practice app, so anybody may see it.
export function makeLessons({ memory, keep = true, open = false } = {}) {
  const tonight = []; // a new lesson can take a few seconds to become searchable, and Bob is right behind her
  return {
    async find(goal, labels) {
      const kept = memory ? await memory.ways(goal, labels).catch(e => (console.error('memory:', e.message), [])) : [];
      const fresh = tonight.filter(w => w.goal === goal && !kept.some(k => k.label === w.label));
      return [
        ...kept.map(k => ({ ...k, tonight: tonight.some(w => w.label === k.label && w.who === k.who) })),
        ...fresh.map(w => ({ ...w, tonight: true })),
      ];
    },
    async learn(who, tips) {
      const at = new Date().toISOString(),
        list = tips.filter(t => !t.label.includes('(private)')).map(t => ({ ...t, who, at, open }));
      tonight.push(...list);
      if (memory && keep) await memory.learn(list).catch(e => console.error('memory:', e.message));
    },
  };
}
