class StoryCreator {
  final String  userId;
  final String  displayName;
  final String  username;
  final String? avatarUrl;
  final bool    isVerified;

  const StoryCreator({
    required this.userId,
    required this.displayName,
    required this.username,
    this.avatarUrl,
    required this.isVerified,
  });

  factory StoryCreator.fromMap(Map<String, dynamic> m) => StoryCreator(
    userId:      m['user_id']      as String? ?? '',
    displayName: m['display_name'] as String? ?? '',
    username:    m['username']     as String? ?? '',
    avatarUrl:   m['avatar_url']   as String?,
    isVerified:  m['is_verified']  as bool?   ?? false,
  );
}

class Story {
  final String  id;
  final String  creatorId;
  final String  mediaUrl;
  final String  mediaType;   // image | video
  final String? thumbnailUrl;
  final String? caption;
  final int     viewCount;
  final String  createdAt;
  final String  expiresAt;
  final bool    isViewed;

  const Story({
    required this.id,
    required this.creatorId,
    required this.mediaUrl,
    required this.mediaType,
    this.thumbnailUrl,
    this.caption,
    required this.viewCount,
    required this.createdAt,
    required this.expiresAt,
    this.isViewed = false,
  });

  factory Story.fromMap(Map<String, dynamic> m) => Story(
    id:           m['id']            as String,
    creatorId:    m['creator_id']    as String,
    mediaUrl:     m['media_url']     as String,
    mediaType:    m['media_type']    as String? ?? 'image',
    thumbnailUrl: m['thumbnail_url'] as String?,
    caption:      m['caption']       as String?,
    viewCount:    m['view_count']    as int?    ?? 0,
    createdAt:    m['created_at']    as String,
    expiresAt:    m['expires_at']    as String,
    isViewed:     m['is_viewed']     as bool?   ?? false,
  );

  Story copyWith({ bool? isViewed }) => Story(
    id:           id,
    creatorId:    creatorId,
    mediaUrl:     mediaUrl,
    mediaType:    mediaType,
    thumbnailUrl: thumbnailUrl,
    caption:      caption,
    viewCount:    viewCount,
    createdAt:    createdAt,
    expiresAt:    expiresAt,
    isViewed:     isViewed ?? this.isViewed,
  );
}

class CreatorStories {
  final StoryCreator? creator;
  final List<Story>   stories;
  final int           unviewedCount;

  const CreatorStories({
    this.creator,
    required this.stories,
    required this.unviewedCount,
  });

  factory CreatorStories.fromMap(Map<String, dynamic> m) {
    final creatorRaw = m['creator'];
    final storiesRaw = (m['stories'] as List<dynamic>?) ?? [];
    return CreatorStories(
      creator:      creatorRaw != null
          ? StoryCreator.fromMap(creatorRaw as Map<String, dynamic>)
          : null,
      stories:      storiesRaw
          .map((s) => Story.fromMap(s as Map<String, dynamic>))
          .toList(),
      unviewedCount: m['unviewed_count'] as int? ?? 0,
    );
  }
}
