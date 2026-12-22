import bcrypt from 'bcryptjs';
import {
  User,
  Skill,
  ExchangeRequest,
  Message,
  Review,
  Story,
  Report,
  Notification,
} from '../config/db.ts';

export async function seedDatabase(forceReset = false): Promise<{ seeded: boolean; counts: Record<string, number> }> {
  const existingUsers = await User.countDocuments({});
  if (existingUsers > 0 && !forceReset) {
    return {
      seeded: false,
      counts: { users: existingUsers },
    };
  }

  if (forceReset) {
    await Promise.all([
      User.deleteMany({}),
      Skill.deleteMany({}),
      ExchangeRequest.deleteMany({}),
      Message.deleteMany({}),
      Review.deleteMany({}),
      Story.deleteMany({}),
      Report.deleteMany({}),
      Notification.deleteMany({}),
    ]);
  }

  const studentPass = await bcrypt.hash(process.env.SEED_STUDENT_PASSWORD || 'Student@123', 10);
  const adminPass = await bcrypt.hash(process.env.SEED_ADMIN_PASSWORD || 'Admin@123', 10);

  const usersCreated = await User.create([
    {
      name: 'Malik Sami',
      email: 'hanzalah@cuilahore.edu.pk',
      passwordHash: studentPass,
      role: 'student',
      regNo: 'FA24-BSE-006',
      department: 'Software Engineering',
      semester: 5,
      bio: 'Full-stack TypeScript and React builder at COMSATS Wah. Always happy to trade MERN architecture sessions for UI/UX systems or competitive DSA prep.',
      avatarUrl: '/src/assets/images/avatar_student_1_1796661483527.jpg',
      skillsToTeach: ['React & TypeScript', 'Node.js & Express', 'MongoDB Schema Design'],
      skillsToLearn: ['Figma UI Systems', 'Python Machine Learning', 'Docker & CI/CD'],
      avgRating: 4.9,
      ratingCount: 2,
      isOnline: true,
      lastSeen: new Date(),
    },
    {
      name: 'Ayesha Siddiqa',
      email: 'ayesha@cuilahore.edu.pk',
      passwordHash: studentPass,
      role: 'student',
      regNo: 'FA23-BCS-018',
      department: 'Computer Science',
      semester: 7,
      bio: 'Product designer & Figma prototyping lead in the ACM student chapter. Looking to sharpen backend API engineering and cloud deployment.',
      avatarUrl: '/src/assets/images/avatar_student_2_1796661484029.jpg',
      skillsToTeach: ['Figma UI Systems', 'Design Tokens & Accessibility', 'Tailwind CSS'],
      skillsToLearn: ['React & TypeScript', 'Node.js & Express', 'SQL Query Optimization'],
      avgRating: 4.8,
      ratingCount: 2,
      isOnline: true,
      lastSeen: new Date(),
    },
    {
      name: 'Mohammad Affan',
      email: 'affan@cuilahore.edu.pk',
      passwordHash: studentPass,
      role: 'student',
      regNo: 'FA24-BSE-040',
      department: 'Software Engineering',
      semester: 5,
      bio: 'Backend systems enthusiast focusing on Python, FastAPI, and applied ML pipelines. Down for peer study sessions at the central library.',
      avatarUrl: '/src/assets/images/avatar_student_3_1796661484986.jpg',
      skillsToTeach: ['Python Machine Learning', 'Data Structures & C++', 'Git & Linux Workflows'],
      skillsToLearn: ['React & TypeScript', 'Figma UI Systems', 'Socket.IO Real-Time Apps'],
      avgRating: 4.7,
      ratingCount: 1,
      isOnline: false,
      lastSeen: new Date(Date.now() - 45 * 60 * 1000),
    },
    {
      name: 'Zainab Tariq',
      email: 'zainab@cuilahore.edu.pk',
      passwordHash: studentPass,
      role: 'student',
      regNo: 'FA24-BSE-021',
      department: 'Artificial Intelligence',
      semester: 5,
      bio: 'AI undergraduate researching NLP and computer vision with PyTorch. Love helping juniors master Calculus & Linear Algebra.',
      avatarUrl: '/src/assets/images/avatar_student_4_1796661484684.jpg',
      skillsToTeach: ['PyTorch & Deep Learning', 'Linear Algebra & Calculus', 'Technical Writing'],
      skillsToLearn: ['Node.js & Express', 'Docker & CI/CD', 'MongoDB Schema Design'],
      avgRating: 5.0,
      ratingCount: 1,
      isOnline: true,
      lastSeen: new Date(),
    },
    {
      name: 'Bilal Ahmed',
      email: 'bilal@cuilahore.edu.pk',
      passwordHash: studentPass,
      role: 'student',
      regNo: 'FA22-BEE-044',
      department: 'Electrical Engineering',
      semester: 8,
      bio: 'Embedded systems & DevOps tinkerer. I teach Docker, Linux servers, and Arduino prototyping in exchange for modern web frontend skills.',
      avatarUrl: '',
      skillsToTeach: ['Docker & CI/CD', 'Embedded C & Arduino', 'Networking Fundamentals'],
      skillsToLearn: ['Tailwind CSS', 'React & TypeScript', 'Technical Writing'],
      avgRating: 4.6,
      ratingCount: 1,
      isOnline: false,
      lastSeen: new Date(Date.now() - 3 * 60 * 60 * 1000),
    },
    {
      name: 'Campus Admin',
      email: 'admin@skillswap.com',
      passwordHash: adminPass,
      role: 'admin',
      regNo: 'ADMIN-WAH-01',
      department: 'Department of Software Engineering',
      semester: 8,
      bio: 'SkillSwap platform moderator and student coordination lead at COMSATS University Islamabad, Wah Campus.',
      avatarUrl: '',
      skillsToTeach: ['Platform Moderation', 'Software Project Management'],
      skillsToLearn: [],
      avgRating: 5.0,
      ratingCount: 0,
      isOnline: true,
      lastSeen: new Date(),
    },
  ]);

  const [hanzalah, ayesha, affan, zainab, bilal, admin] = usersCreated;

  const skillsCreated = await Skill.create([
    {
      owner: hanzalah._id,
      name: 'React & TypeScript',
      category: 'Web Development',
      description: 'Component architecture, custom hooks, strict TypeScript patterns, and Vite SPA performance.',
      level: 'Advanced',
      type: 'teach',
      tags: ['react', 'typescript', 'frontend', 'hooks'],
    },
    {
      owner: hanzalah._id,
      name: 'Node.js & Express',
      category: 'Web Development',
      description: 'REST API design, JWT auth middleware, Zod validation, and clean controller structure.',
      level: 'Advanced',
      type: 'teach',
      tags: ['nodejs', 'express', 'api', 'backend'],
    },
    {
      owner: hanzalah._id,
      name: 'Figma UI Systems',
      category: 'UI/UX Design',
      description: 'Looking to master auto-layout, design tokens, and interactive component variants.',
      level: 'Beginner',
      type: 'learn',
      tags: ['figma', 'ui', 'design-systems'],
    },
    {
      owner: ayesha._id,
      name: 'Figma UI Systems',
      category: 'UI/UX Design',
      description: 'Design tokens, spacing grids, responsive prototyping, and handoff workflows for developers.',
      level: 'Advanced',
      type: 'teach',
      tags: ['figma', 'ux', 'prototyping', 'design'],
    },
    {
      owner: ayesha._id,
      name: 'Tailwind CSS',
      category: 'UI/UX Design',
      description: 'Clean responsive layouts, dark mode theming, and accessible micro-interactions.',
      level: 'Advanced',
      type: 'teach',
      tags: ['tailwind', 'css', 'responsive'],
    },
    {
      owner: ayesha._id,
      name: 'React & TypeScript',
      category: 'Web Development',
      description: 'Want to convert my Figma prototypes into production TypeScript React components.',
      level: 'Intermediate',
      type: 'learn',
      tags: ['react', 'typescript'],
    },
    {
      owner: affan._id,
      name: 'Python Machine Learning',
      category: 'AI & Data Science',
      description: 'Scikit-learn pipelines, feature engineering, model evaluation, and Pandas data wrangling.',
      level: 'Advanced',
      type: 'teach',
      tags: ['python', 'ml', 'scikit-learn', 'pandas'],
    },
    {
      owner: affan._id,
      name: 'Data Structures & C++',
      category: 'Academics & Math',
      description: 'Trees, graphs, dynamic programming, and interview problem breakdown for semester prep.',
      level: 'Advanced',
      type: 'teach',
      tags: ['dsa', 'cpp', 'algorithms'],
    },
    {
      owner: zainab._id,
      name: 'PyTorch & Deep Learning',
      category: 'AI & Data Science',
      description: 'Neural networks from scratch, CNNs, and fine-tuning transformer models for FYP projects.',
      level: 'Advanced',
      type: 'teach',
      tags: ['pytorch', 'ai', 'deep-learning'],
    },
    {
      owner: zainab._id,
      name: 'Linear Algebra & Calculus',
      category: 'Academics & Math',
      description: 'Eigenvalues, matrix decompositions, and multivariable calculus intuition for CS/SE students.',
      level: 'Advanced',
      type: 'teach',
      tags: ['math', 'calculus', 'linear-algebra'],
    },
    {
      owner: bilal._id,
      name: 'Docker & CI/CD',
      category: 'Cybersecurity',
      description: 'Containerizing Node/Python apps, Docker Compose, and automated GitHub Actions pipelines.',
      level: 'Intermediate',
      type: 'teach',
      tags: ['docker', 'devops', 'cicd'],
    },
    {
      owner: bilal._id,
      name: 'Embedded C & Arduino',
      category: 'Mobile Dev',
      description: 'Sensor interfacing, PWM, serial protocols, and hardware debugging for robotics labs.',
      level: 'Advanced',
      type: 'teach',
      tags: ['arduino', 'embedded', 'iot'],
    },
  ]);

  const requestsCreated = await ExchangeRequest.create([
    {
      sender: hanzalah._id,
      receiver: ayesha._id,
      offeredSkill: 'React & TypeScript',
      requestedSkill: 'Figma UI Systems',
      message: 'Hey Ayesha! Saw your design system work—would love to swap 2 React sessions for Figma auto-layout mentoring.',
      status: 'completed',
    },
    {
      sender: affan._id,
      receiver: hanzalah._id,
      offeredSkill: 'Python Machine Learning',
      requestedSkill: 'Node.js & Express',
      message: 'Can walk you through Scikit-learn pipelines if you help me structure my Express REST API.',
      status: 'accepted',
    },
    {
      sender: bilal._id,
      receiver: hanzalah._id,
      offeredSkill: 'Docker & CI/CD',
      requestedSkill: 'React & TypeScript',
      message: 'Happy to help containerize your SkillSwap project in exchange for React hooks practice!',
      status: 'pending',
    },
    {
      sender: zainab._id,
      receiver: ayesha._id,
      offeredSkill: 'Linear Algebra & Calculus',
      requestedSkill: 'Tailwind CSS',
      message: 'Need help polishing our AI lab portfolio site—can tutor Linear Algebra in return.',
      status: 'completed',
    },
  ]);

  const [completedSwap1, acceptedSwap, , completedSwap2] = requestsCreated;

  await Review.create([
    {
      reviewer: hanzalah._id,
      reviewee: ayesha._id,
      exchangeRequest: completedSwap1._id,
      rating: 5,
      comment: 'Ayesha explained Figma variants and spacing tokens with crystal clarity. Built my entire dashboard wireframe in one afternoon!',
    },
    {
      reviewer: ayesha._id,
      reviewee: hanzalah._id,
      exchangeRequest: completedSwap1._id,
      rating: 5,
      comment: 'Super patient mentor—helped me wire strict TypeScript props and custom hooks without feeling overwhelmed.',
    },
    {
      reviewer: zainab._id,
      reviewee: ayesha._id,
      exchangeRequest: completedSwap2._id,
      rating: 5,
      comment: 'Clean Tailwind grid techniques and great eye for typography contrast.',
    },
  ]);

  const convHanzalahAyesha = [String(hanzalah._id), String(ayesha._id)].sort().join('_');
  const convHanzalahAffan = [String(hanzalah._id), String(affan._id)].sort().join('_');

  await Message.create([
    {
      conversationId: convHanzalahAyesha,
      sender: hanzalah._id,
      receiver: ayesha._id,
      text: 'Salam Ayesha! Ready for our Figma tokens swap after the 2 PM lecture?',
      readAt: new Date(Date.now() - 3600 * 1000),
      createdAt: new Date(Date.now() - 7200 * 1000),
    },
    {
      conversationId: convHanzalahAyesha,
      sender: ayesha._id,
      receiver: hanzalah._id,
      text: 'Walaikum Assalam! Yes, let us meet at the SE Lab wing—bring your TypeScript starter repo too.',
      readAt: new Date(Date.now() - 3000 * 1000),
      createdAt: new Date(Date.now() - 5400 * 1000),
    },
    {
      conversationId: convHanzalahAffan,
      sender: affan._id,
      receiver: hanzalah._id,
      text: 'Hey Hanzalah, thanks for accepting the ML ↔ Express swap! When works for session 1?',
      readAt: null,
      createdAt: new Date(Date.now() - 1800 * 1000),
    },
  ]);

  const in24Hours = new Date(Date.now() + 24 * 60 * 60 * 1000);
  await Story.create([
    {
      author: ayesha._id,
      text: 'Hosting a 45-min Figma Auto-Layout & Design Tokens jam in CS Block Room 204 today at 3:30 PM. Drop a swap request if you want a seat!',
      imageUrl: '/src/assets/images/feature_peer_mentoring_1796661484070.jpg',
      bgTheme: 'indigo',
      expiresAt: in24Hours,
      viewers: [hanzalah._id],
    },
    {
      author: affan._id,
      text: 'Just finished grading our mock DSA prep sheet—happy to walk any FA24/FA25 batch student through graph BFS/DFS tonight.',
      imageUrl: '',
      bgTheme: 'emerald',
      expiresAt: in24Hours,
      viewers: [],
    },
    {
      author: zainab._id,
      text: 'Looking for someone to trade Docker container setup for PyTorch & Transformer fine-tuning tips!',
      imageUrl: '',
      bgTheme: 'violet',
      expiresAt: in24Hours,
      viewers: [],
    },
  ]);

  await Report.create([
    {
      reporter: ayesha._id,
      targetUser: bilal._id,
      targetSkill: skillsCreated[11]._id,
      reason: 'Skill description should specify whether hardware components are brought by students to lab sessions.',
      status: 'open',
    },
  ]);

  await Notification.create([
    {
      user: hanzalah._id,
      type: 'request',
      text: 'Bilal Ahmed sent you a swap request: Docker & CI/CD ↔ React & TypeScript',
      link: '/requests',
      isRead: false,
    },
    {
      user: hanzalah._id,
      type: 'message',
      text: 'Mohammad Affan sent you a new message about your ML ↔ Express swap',
      link: `/chat?user=${String(affan._id)}`,
      isRead: false,
    },
    {
      user: admin._id,
      type: 'system',
      text: '1 open moderation report awaiting review',
      link: '/admin',
      isRead: false,
    },
    {
      user: ayesha._id,
      type: 'accepted',
      text: `${String(acceptedSwap.offeredSkill)} collaboration active in your network`,
      link: '/requests',
      isRead: true,
    },
  ]);

  return {
    seeded: true,
    counts: {
      users: usersCreated.length,
      skills: skillsCreated.length,
      requests: requestsCreated.length,
      stories: 3,
    },
  };
}
