export type MockTask = {
  id: string;
  title: string;
  category: string;
  description: string;
  reward: number;
  minutes: number;
  difficulty: "Easy" | "Medium";
  slots: number;
  icon: string;
  tone: string;
  featured?: boolean;
};

export const mockTasks: MockTask[] = [
  { id: "demo-task-app-review", title: "Test a new mobile shopping app", category: "App testing", description: "Explore the shopping flow and share clear feedback about what feels easy or confusing.", reward: 18, minutes: 12, difficulty: "Easy", slots: 24, icon: "✳", tone: "lavender", featured: true },
  { id: "demo-task-survey", title: "Share your views on digital payments", category: "Surveys", description: "Answer a short survey about how people use mobile money and digital payments in Ghana.", reward: 8, minutes: 7, difficulty: "Easy", slots: 80, icon: "◎", tone: "mint" },
  { id: "demo-task-website", title: "Review a local business website", category: "Website testing", description: "Visit a sample website and describe how easy it is to find key information.", reward: 14, minutes: 15, difficulty: "Medium", slots: 16, icon: "◇", tone: "peach" },
  { id: "demo-task-data", title: "Organise a sample product list", category: "Data tasks", description: "Check a small sample catalogue for missing details and inconsistent product names.", reward: 10, minutes: 10, difficulty: "Easy", slots: 35, icon: "▦", tone: "blue" },
  { id: "demo-task-research", title: "Compare everyday delivery options", category: "Research", description: "Compare a few sample delivery services and summarise the differences that matter most.", reward: 22, minutes: 20, difficulty: "Medium", slots: 12, icon: "⌕", tone: "lavender" },
  { id: "demo-task-survey-2", title: "Help improve a learning experience", category: "Surveys", description: "Give feedback on a short learning product concept designed for mobile users.", reward: 6, minutes: 5, difficulty: "Easy", slots: 60, icon: "✦", tone: "mint" }
];
