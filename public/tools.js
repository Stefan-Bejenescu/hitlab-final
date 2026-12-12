// The sidebar: instruments grouped by stage. Local ones act on the board directly; the rest hand a recipe to a Dot,
// exactly as if you had asked in chat, so the sidebar and the conversation always behave the same.
//   needs: 'idea' | 'song' | 'video' — the instrument works on the selected card of that kind (or asks for one).
export const STAGES = ['Start', 'Plan', 'Make'];
export const FAMILIES = [
  { id: 'idea', stage: 'Start', name: 'Ideas', about: 'Write one down, or ask for some', icon: 'bulb', who: 'byte', show: ['idea', 'ideate', 'ideas'] },
  { id: 'song', stage: 'Start', name: 'Song', about: 'Import a song and understand it', icon: 'wave', who: 'echo', show: ['import_song', 'listen'] },
  { id: 'understand', stage: 'Start', name: 'Understanding', about: 'What we know about the audience, the culture, the artist and the song', icon: 'find', who: 'byte', show: ['wiki', 'deepen', 'research', 'learn'] },
  { id: 'insight', stage: 'Plan', name: 'Opportunities', about: 'Where this song can win', icon: 'trend', who: 'byte', show: ['opportunities'] },
  { id: 'scenario', stage: 'Plan', name: 'Scenario', about: 'From an idea to a script and shot list', icon: 'doc', who: 'byte', show: ['develop', 'shoot'] },
  { id: 'snippet', stage: 'Make', name: 'Snippets', about: 'The parts of the song to use', icon: 'cutter', who: 'echo', show: ['moments'] },
  { id: 'footage', stage: 'Make', name: 'Footage', about: 'Import raw video and look at it', icon: 'film', who: 'cut', show: ['import_video', 'describe'] },
  { id: 'edit', stage: 'Make', name: 'Edit', about: 'Cut footage to the song and render', icon: 'video', who: 'cut', show: ['edit'] },
];
export const TOOLS = [
  { id: 'idea', who: 'byte', name: 'New idea', about: 'A blank idea card', icon: 'pen', run: b => b.note() },
  { id: 'ideate', who: 'byte', name: 'Fill the board with ideas', about: 'Up to twelve different ideas from what we understand', icon: 'grid', run: b => b.recipe('byte', 'ideate') },
  { id: 'ideas', who: 'byte', name: 'Suggest three ideas', about: 'Three content ideas for this song, grounded in research', icon: 'spark', run: b => b.recipe('byte', 'ideas') },
  { id: 'import_song', who: 'echo', name: 'Import a song', about: 'An audio file from this computer', icon: 'music', run: b => b.upload('audio/*') },
  { id: 'listen', who: 'echo', name: 'Understand the song', about: 'Sections, energy, tempo and what to use', icon: 'wave', needs: 'song', run: (b, c) => b.recipe('echo', 'listen', c) },
  { id: 'wiki', who: 'byte', name: 'Open the wiki', about: 'Read what the team understands, and the questions still open', icon: 'doc', run: b => b.wiki() },
  { id: 'deepen', who: 'byte', name: 'Deepen understanding', about: 'Byte researches the audiences, their culture and the song, and writes it up', icon: 'find', run: b => b.recipe('byte', 'deepen') },
  { id: 'learn', who: 'byte', name: 'Learn from past campaigns', about: 'Lessons from what the label’s campaigns did, into the wiki', icon: 'trend', run: b => b.recipe('byte', 'learn') },
  { id: 'opportunities', who: 'byte', name: 'Find opportunities', about: 'Where this song can win, from what we know', icon: 'trend', run: b => b.recipe('byte', 'opportunities') },
  { id: 'research', who: 'byte', name: 'Research a question', about: 'Byte reads the web and writes what it learns into the wiki', icon: 'find', run: b => b.question('byte', 'research', 'What should Byte find out? For example: “Which TikTok formats are lifting Romanian dance-pop this month?”') },
  { id: 'develop', who: 'byte', name: 'Develop an idea', about: 'A format and a timed script, inside the idea', icon: 'doc', needs: 'idea', run: (b, c) => b.recipe('byte', 'develop', c) },
  { id: 'shoot', who: 'cut', name: 'Shot list', about: 'What to film, shot by shot, for an idea', icon: 'frames', needs: 'idea', run: (b, c) => b.recipe('cut', 'shoot', c) },
  { id: 'moments', who: 'echo', name: 'Find moments', about: 'Hook, loops and cut points, as snippets', icon: 'cutter', needs: 'song', run: (b, c) => b.recipe('echo', 'moments', c) },
  { id: 'import_video', who: 'cut', name: 'Import raw video', about: 'Footage from this computer', icon: 'film', run: b => b.upload('video/*,image/*') },
  { id: 'describe', who: 'cut', name: 'Look at footage', about: 'What is in each clip, and what it is good for', icon: 'eye', needs: 'video', run: (b, c) => b.recipe('cut', 'footage', c) },
  { id: 'edit', who: 'cut', name: 'Edit to the song', about: 'Cut the footage to an idea and render it', icon: 'video', run: (b, c) => b.recipe('cut', 'edit', c) },
];
export const tool = id => TOOLS.find(t => t.id === id);
