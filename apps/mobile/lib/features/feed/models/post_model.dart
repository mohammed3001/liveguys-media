class PostProfile {
  final String displayName;
  final String username;
  final String? avatarUrl;
  final bool   isVerified;

  const PostProfile({
    required this.displayName,
    required this.username,
    this.avatarUrl,
    required this.isVerified,
  });

  factory PostProfile.fromMap(Map<String, dynamic> m) => PostProfile(
    displayName: m['display_name'] as String? ?? '',
    username:    m['username']     as String? ?? '',
    avatarUrl:   m['avatar_url']   as String?,
    isVerified:  m['is_verified']  as bool?   ?? false,
  );
}

class Post {
  final String     id;
  final String     type;           // video | image | text
  final String     visibility;     // public | subscribers | ppv
  final String?    caption;
  final String?    hlsUrl;
  final String?    thumbnailUrl;
  final int        likeCount;
  final int        commentCount;
  final int        saveCount;
  final int        shareCount;
  final int        viewCount;
  final double     engagementScore;
  final String?    publishedAt;
  final PostProfile? profile;
  bool             isLiked;
  bool             isSaved;

  Post({
    required this.id,
    required this.type,
    required this.visibility,
    this.caption,
    this.hlsUrl,
    this.thumbnailUrl,
    required this.likeCount,
    required this.commentCount,
    required this.saveCount,
    required this.shareCount,
    required this.viewCount,
    required this.engagementScore,
    this.publishedAt,
    this.profile,
    this.isLiked = false,
    this.isSaved = false,
  });

  factory Post.fromMap(Map<String, dynamic> m) {
    final profileRaw = m['profiles'];
    return Post(
      id:              m['id']              as String,
      type:            m['type']            as String? ?? 'video',
      visibility:      m['visibility']      as String? ?? 'public',
      caption:         m['caption']         as String?,
      hlsUrl:          m['hls_url']         as String?,
      thumbnailUrl:    m['thumbnail_url']   as String?,
      likeCount:       m['like_count']      as int? ?? 0,
      commentCount:    m['comment_count']   as int? ?? 0,
      saveCount:       m['save_count']      as int? ?? 0,
      shareCount:      m['share_count']     as int? ?? 0,
      viewCount:       m['view_count']      as int? ?? 0,
      engagementScore: (m['engagement_score'] as num?)?.toDouble() ?? 0,
      publishedAt:     m['published_at']    as String?,
      isLiked:         m['is_liked']         as bool? ?? false,
      isSaved:         m['is_saved']         as bool? ?? false,
      profile: profileRaw is Map<String, dynamic>
          ? PostProfile.fromMap(profileRaw)
          : null,
    );
  }

  Post copyWith({ bool? isLiked, bool? isSaved, int? likeCount, int? saveCount, int? commentCount }) => Post(
    id:              id,
    type:            type,
    visibility:      visibility,
    caption:         caption,
    hlsUrl:          hlsUrl,
    thumbnailUrl:    thumbnailUrl,
    likeCount:       likeCount    ?? this.likeCount,
    commentCount:    commentCount ?? this.commentCount,
    saveCount:       saveCount    ?? this.saveCount,
    shareCount:      shareCount,
    viewCount:       viewCount,
    engagementScore: engagementScore,
    publishedAt:     publishedAt,
    profile:         profile,
    isLiked:         isLiked ?? this.isLiked,
    isSaved:         isSaved ?? this.isSaved,
  );
}
