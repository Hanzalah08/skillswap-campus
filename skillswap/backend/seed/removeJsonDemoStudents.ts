import {
  ExchangeRequest,
  FriendRequest,
  Message,
  Notification,
  Report,
  Review,
  Skill,
  Story,
  User,
} from '../config/db.ts';

/** Permanently removes the JSON-seeded demo profiles and records linked to them. */
export async function removeJsonDemoStudents(): Promise<number> {
  const demoEmails = [
    'demo.student.one@example.test',
    'demo.student.two@example.test',
    'demo.student.three@example.test',
  ];
  const demoUsers = await User.find({
    $or: [{ seedSource: 'json-demo' }, { email: { $in: demoEmails } }],
  }).select('_id');
  const ids = (Array.isArray(demoUsers) ? demoUsers : [])
    .map((user: { _id?: unknown }) => user._id)
    .filter((id: unknown) => id !== undefined && id !== null);

  if (ids.length === 0) return 0;

  const requestFilter = { $or: [{ sender: { $in: ids } }, { receiver: { $in: ids } }] };
  const requests = await ExchangeRequest.find(requestFilter).select('_id');
  const requestIds = (Array.isArray(requests) ? requests : [])
    .map((request: { _id?: unknown }) => request._id)
    .filter((id: unknown) => id !== undefined && id !== null);

  await Promise.all([
    Skill.deleteMany({ owner: { $in: ids } }),
    ExchangeRequest.deleteMany(requestFilter),
    FriendRequest.deleteMany(requestFilter),
    Message.deleteMany(requestFilter),
    Review.deleteMany({
      $or: [
        { reviewer: { $in: ids } },
        { reviewee: { $in: ids } },
        { exchangeRequest: { $in: requestIds } },
      ],
    }),
    Story.deleteMany({ author: { $in: ids } }),
    Report.deleteMany({ $or: [{ reporter: { $in: ids } }, { targetUser: { $in: ids } }] }),
    Notification.deleteMany({ user: { $in: ids } }),
    User.deleteMany({ _id: { $in: ids } }),
  ]);

  return ids.length;
}
