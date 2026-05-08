class LiveSession {
  final String  id;
  final String  creatorId;
  final String  title;
  final String  status;
  final bool    isPrivate;
  final int     privateThresholdCredits;
  final int     viewerCount;
  final int     totalGiftsCredits;
  final String? startedAt;

  const LiveSession({
    required this.id,
    required this.creatorId,
    required this.title,
    required this.status,
    required this.isPrivate,
    required this.privateThresholdCredits,
    required this.viewerCount,
    required this.totalGiftsCredits,
    this.startedAt,
  });

  factory LiveSession.fromJson(Map<String, dynamic> j) => LiveSession(
    id:                      j['id']                      as String,
    creatorId:               j['creatorId']               as String,
    title:                   j['title']                   as String,
    status:                  j['status']                  as String,
    isPrivate:               j['isPrivate']               as bool? ?? false,
    privateThresholdCredits: j['privateThresholdCredits'] as int?  ?? 0,
    viewerCount:             j['viewerCount']             as int?  ?? 0,
    totalGiftsCredits:       j['totalGiftsCredits']       as int?  ?? 0,
    startedAt:               j['startedAt']               as String?,
  );
}

class StreamChatMessage {
  final String  id;
  final String  userId;
  final String  username;
  final String? avatarUrl;
  final String  message;
  final String  sentAt;

  const StreamChatMessage({
    required this.id,
    required this.userId,
    required this.username,
    this.avatarUrl,
    required this.message,
    required this.sentAt,
  });

  factory StreamChatMessage.fromJson(Map<String, dynamic> j) {
    final profile = j['profiles'] as Map<String, dynamic>? ?? {};
    return StreamChatMessage(
      id:        j['id']      as String,
      userId:    j['user_id'] as String? ?? '',
      username:  profile['username']    as String? ?? 'user',
      avatarUrl: profile['avatar_url']  as String?,
      message:   j['message'] as String,
      sentAt:    j['sentAt']  as String? ?? j['sent_at'] as String? ?? '',
    );
  }
}

class GiftCatalogItem {
  final String  id;
  final String  name;
  final String? iconUrl;
  final int     creditsCost;

  const GiftCatalogItem({
    required this.id,
    required this.name,
    this.iconUrl,
    required this.creditsCost,
  });

  factory GiftCatalogItem.fromJson(Map<String, dynamic> j) => GiftCatalogItem(
    id:          j['id']           as String,
    name:        j['name']         as String,
    iconUrl:     j['iconUrl']      as String? ?? j['icon_url'] as String?,
    creditsCost: j['creditsCost']  as int?    ?? j['credits_cost'] as int? ?? 0,
  );
}
