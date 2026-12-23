export const CFG = {
  backend: 'mock', // 'firestore' | 'http' | 'mock'
  firebase: {
    projectId: '__PROJECT_ID__',
    apiKey: '__API_KEY__',
    docPath: 'rooms/main'
  },
  http: { url: '' },
  features: {
    good: true, // positive drops ("حاجة حلوة") that also water the tree
    defer: true, // push a drop to next month
    weekly: true, // one non-conflict question a week
    seasons: true, // month summary
    milestones: true // small celebration at growth milestones
  }
};
