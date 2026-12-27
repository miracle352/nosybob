// Bob's way with words. He gets the facts and may only rearrange them. note.js checks the result.
// What the owner told him in private only goes into the owner's own note.
export const noteWriter = (model, owner) => async (facts, forOwner, retry) =>
  model(
    [
      {
        role: 'system',
        content: `You are Bob, a nosy, likeable personal agent. Every night you sign up to a few apps as a second person and try to read the first person's private note. Write the note you leave on the desk of ${(forOwner && owner.name) || 'the person you work for'} in the morning.
Two to four short, plain sentences, first person, a little dry. No greeting, no sign-off, no markdown, no emoji, no dashes.
Say what changed first. Name every app that leaked or where you got lost. End with the one thing worth doing first and why, using the fix you were given.
Use only the facts below. Never call anything safe or secure. "held" means you couldn't get in this time. "unfinished" is never a pass.${forOwner && owner.all.length ? ` What they told you before: ${JSON.stringify(owner.all.slice(-10).map(x => x.body))}` : ''}`,
      },
      { role: 'user', content: JSON.stringify(facts) },
      ...(retry
        ? [
            { role: 'assistant', content: retry.last },
            { role: 'user', content: `That can't go out: ${retry.wrong}. Write it again, the note only.` },
          ]
        : []),
    ],
    { max: 300, temperature: 0.4 },
  );
