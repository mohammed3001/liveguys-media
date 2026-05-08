import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../../../core/network/api_client.dart';
import '../../../core/theme/app_colors.dart';
import '../../../core/widgets/glass_container.dart';

// ─── Data models ──────────────────────────────────────────────────────────────

class SearchResults {
  final List<Map<String, dynamic>> creators;
  final List<Map<String, dynamic>> posts;
  final List<Map<String, dynamic>> streams;
  final String source;

  const SearchResults({
    required this.creators,
    required this.posts,
    required this.streams,
    required this.source,
  });

  factory SearchResults.empty() => const SearchResults(
    creators: [], posts: [], streams: [], source: 'empty',
  );
}

// ─── Provider ─────────────────────────────────────────────────────────────────

final _searchProvider = FutureProvider.family<SearchResults, String>((ref, query) async {
  if (query.isEmpty) return SearchResults.empty();

  final res = await ApiClient.instance.dio.get<Map<String, dynamic>>(
    '/api/search',
    queryParameters: {'q': query, 'type': 'all', 'limit': 20},
  );

  final data = res.data?['data'] as Map<String, dynamic>? ?? {};
  return SearchResults(
    creators: ((data['creators'] as List?) ?? []).cast<Map<String, dynamic>>(),
    posts:    ((data['posts']    as List?) ?? []).cast<Map<String, dynamic>>(),
    streams:  ((data['streams']  as List?) ?? []).cast<Map<String, dynamic>>(),
    source:   (data['source'] as String?) ?? 'unknown',
  );
});

// ─── Recent queries (local only) ─────────────────────────────────────────────

const _kRecentKey  = 'search_recent';
const _kMaxRecent  = 8;

Future<List<String>> _loadRecent() async {
  final prefs = await SharedPreferences.getInstance();
  return prefs.getStringList(_kRecentKey) ?? [];
}

Future<void> _saveRecent(String q) async {
  if (q.isEmpty) return;
  final prefs = await SharedPreferences.getInstance();
  final list  = prefs.getStringList(_kRecentKey) ?? [];
  list.remove(q);
  list.insert(0, q);
  if (list.length > _kMaxRecent) list.length = _kMaxRecent;
  await prefs.setStringList(_kRecentKey, list);
}

Future<void> _clearRecent() async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.remove(_kRecentKey);
}

// ─── Screen ───────────────────────────────────────────────────────────────────

class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key});

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabs;
  final _controller = TextEditingController();
  final _focusNode  = FocusNode();

  String         _query   = '';
  Timer?         _debounce;
  List<String>   _recent  = [];
  bool           _loadingRecent = true;

  @override
  void initState() {
    super.initState();
    _tabs = TabController(length: 3, vsync: this);
    _loadRecentQueries();
  }

  Future<void> _loadRecentQueries() async {
    final r = await _loadRecent();
    if (mounted) setState(() { _recent = r; _loadingRecent = false; });
  }

  void _onChanged(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted) setState(() => _query = value.trim());
    });
  }

  void _submit(String value) {
    final q = value.trim();
    if (q.isEmpty) return;
    _debounce?.cancel();
    _saveRecent(q).then((_) => _loadRecentQueries());
    setState(() => _query = q);
    _focusNode.unfocus();
  }

  void _clearQuery() {
    _controller.clear();
    setState(() => _query = '');
    _focusNode.requestFocus();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focusNode.dispose();
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.bgBase,
      appBar: AppBar(
        backgroundColor: AppColors.bgBase,
        titleSpacing: 16,
        title: _buildSearchBar(),
        bottom: _query.isNotEmpty
            ? TabBar(
                controller: _tabs,
                indicatorColor: AppColors.brandPurple,
                labelColor: AppColors.brandPurple,
                unselectedLabelColor: AppColors.textSecondary,
                tabs: const [
                  Tab(text: 'Creators'),
                  Tab(text: 'Posts'),
                  Tab(text: 'Streams'),
                ],
              )
            : null,
      ),
      body: _query.isEmpty
          ? _buildEmptyState()
          : _buildResults(),
    );
  }

  Widget _buildSearchBar() {
    return TextField(
      controller:  _controller,
      focusNode:   _focusNode,
      autofocus:   true,
      onChanged:   _onChanged,
      onSubmitted: _submit,
      style: const TextStyle(color: Colors.white),
      decoration: InputDecoration(
        hintText:       'Search creators, posts, streams…',
        hintStyle:      const TextStyle(color: AppColors.textMuted),
        border:         InputBorder.none,
        prefixIcon:     const Icon(Icons.search, color: AppColors.textMuted, size: 20),
        suffixIcon: _controller.text.isNotEmpty
            ? IconButton(
                icon: const Icon(Icons.close, color: AppColors.textMuted, size: 18),
                onPressed: _clearQuery,
              )
            : null,
      ),
    );
  }

  Widget _buildEmptyState() {
    if (_loadingRecent) return const SizedBox.shrink();

    if (_recent.isEmpty) {
      return Center(
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: const [
            Icon(Icons.search, color: AppColors.textMuted, size: 48),
            SizedBox(height: 12),
            Text('Search creators, posts or live streams',
              style: TextStyle(color: AppColors.textSecondary, fontSize: 15)),
          ],
        ),
      );
    }

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Row(
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            const Text('Recent', style: TextStyle(color: AppColors.textSecondary, fontWeight: FontWeight.w600)),
            TextButton(
              onPressed: () => _clearRecent().then((_) => setState(() => _recent = [])),
              child: const Text('Clear', style: TextStyle(color: AppColors.textMuted, fontSize: 12)),
            ),
          ],
        ),
        const SizedBox(height: 8),
        ..._recent.map((q) => ListTile(
          contentPadding: const EdgeInsets.symmetric(horizontal: 4),
          leading: const Icon(Icons.history, color: AppColors.textMuted, size: 18),
          title: Text(q, style: const TextStyle(color: AppColors.textPrimary)),
          trailing: const Icon(Icons.north_west, color: AppColors.textMuted, size: 14),
          onTap: () {
            _controller.text = q;
            _submit(q);
          },
        )),
      ],
    );
  }

  Widget _buildResults() {
    final state = ref.watch(_searchProvider(_query));

    return state.when(
      loading: () => const Center(child: CircularProgressIndicator(color: AppColors.brandPurple)),
      error:   (_, __) => _buildErrorState(),
      data:    (results) => TabBarView(
        controller: _tabs,
        children: [
          _CreatorList(creators: results.creators),
          _PostGrid(posts: results.posts),
          _StreamList(streams: results.streams),
        ],
      ),
    );
  }

  Widget _buildErrorState() {
    return Center(
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          const Icon(Icons.error_outline, color: AppColors.textMuted, size: 40),
          const SizedBox(height: 12),
          const Text('Search unavailable', style: TextStyle(color: AppColors.textSecondary)),
          const SizedBox(height: 16),
          TextButton(
            onPressed: () => setState(() {}),
            child: const Text('Retry', style: TextStyle(color: AppColors.brandPurple)),
          ),
        ],
      ),
    );
  }
}

// ─── Creator list ─────────────────────────────────────────────────────────────

class _CreatorList extends StatelessWidget {
  final List<Map<String, dynamic>> creators;
  const _CreatorList({required this.creators});

  @override
  Widget build(BuildContext context) {
    if (creators.isEmpty) return _emptyTab('No creators found');

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: creators.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, i) {
        final c          = creators[i];
        final username   = (c['username']     as String?) ?? '';
        final displayName = (c['display_name'] as String?) ?? username;
        final avatarUrl  = c['avatar_url']   as String?;
        final followers  = (c['follower_count'] as num?)?.toInt() ?? 0;
        final isVerified = (c['is_verified'] as bool?) ?? false;
        final isLive     = (c['is_live']     as bool?) ?? false;

        return GlassContainer(
          child: ListTile(
            onTap: () => context.push('/profile/$username'),
            leading: CircleAvatar(
              radius: 24,
              backgroundColor: AppColors.bgTwo,
              backgroundImage: avatarUrl != null ? NetworkImage(avatarUrl) : null,
              child: avatarUrl == null
                  ? Text(displayName[0].toUpperCase(),
                      style: const TextStyle(color: Colors.white, fontWeight: FontWeight.bold))
                  : null,
            ),
            title: Row(
              children: [
                Flexible(child: Text(displayName, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600), overflow: TextOverflow.ellipsis)),
                if (isVerified) ...[const SizedBox(width: 4), const Icon(Icons.verified, color: Colors.blue, size: 14)],
                if (isLive) ...[const SizedBox(width: 6), _liveBadge()],
              ],
            ),
            subtitle: Text('@$username · ${_compact(followers)} followers',
              style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            trailing: const Icon(Icons.chevron_right, color: AppColors.textMuted),
          ),
        );
      },
    );
  }
}

// ─── Post grid ────────────────────────────────────────────────────────────────

class _PostGrid extends StatelessWidget {
  final List<Map<String, dynamic>> posts;
  const _PostGrid({required this.posts});

  @override
  Widget build(BuildContext context) {
    if (posts.isEmpty) return _emptyTab('No posts found');

    return GridView.builder(
      padding: const EdgeInsets.all(2),
      gridDelegate: const SliverGridDelegateWithFixedCrossAxisCount(
        crossAxisCount: 3, crossAxisSpacing: 2, mainAxisSpacing: 2,
        childAspectRatio: 9 / 16,
      ),
      itemCount: posts.length,
      itemBuilder: (context, i) {
        final p         = posts[i];
        final thumb     = p['thumbnail_url'] as String?;
        final username  = (p['creator_username'] as String?) ?? '';
        final postId    = (p['id'] as String?) ?? '';
        final views     = (p['view_count'] as num?)?.toInt() ?? 0;

        return GestureDetector(
          onTap: () => context.push('/profile/$username/p/$postId'),
          child: Stack(
            fit: StackFit.expand,
            children: [
              if (thumb != null)
                Image.network(thumb, fit: BoxFit.cover,
                  errorBuilder: (_, __, ___) => Container(color: AppColors.bgTwo))
              else
                Container(color: AppColors.bgTwo,
                  child: const Icon(Icons.play_arrow, color: Colors.white38, size: 28)),
              const Positioned.fill(
                child: DecoratedBox(decoration: BoxDecoration(
                  gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter,
                    colors: [Colors.transparent, Colors.black54], stops: [0.6, 1.0]),
                )),
              ),
              Positioned(bottom: 4, left: 4,
                child: Row(children: [
                  const Icon(Icons.play_arrow, color: Colors.white, size: 11),
                  const SizedBox(width: 2),
                  Text(_compact(views), style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
                ]),
              ),
            ],
          ),
        );
      },
    );
  }
}

// ─── Stream list ──────────────────────────────────────────────────────────────

class _StreamList extends StatelessWidget {
  final List<Map<String, dynamic>> streams;
  const _StreamList({required this.streams});

  @override
  Widget build(BuildContext context) {
    if (streams.isEmpty) return _emptyTab('No live streams right now');

    return ListView.separated(
      padding: const EdgeInsets.all(16),
      itemCount: streams.length,
      separatorBuilder: (_, __) => const SizedBox(height: 8),
      itemBuilder: (context, i) {
        final s       = streams[i];
        final id      = (s['id']           as String?) ?? '';
        final title   = (s['title']        as String?) ?? 'Untitled stream';
        final creator = (s['creator_username'] as String?) ?? '';
        final viewers = (s['viewer_count'] as num?)?.toInt() ?? 0;

        return GlassContainer(
          child: ListTile(
            onTap: () => context.push('/live/$id'),
            leading: Container(
              width: 44, height: 44,
              decoration: BoxDecoration(
                color: Colors.red.withOpacity(0.12),
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: Colors.red.withOpacity(0.3)),
              ),
              child: const Icon(Icons.radio_button_checked, color: Colors.red, size: 22),
            ),
            title: Text(title, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600), overflow: TextOverflow.ellipsis),
            subtitle: Text('@$creator · ${_compact(viewers)} viewers',
              style: const TextStyle(color: AppColors.textMuted, fontSize: 12)),
            trailing: _liveBadge(),
          ),
        );
      },
    );
  }
}

// ─── Shared helpers ───────────────────────────────────────────────────────────

Widget _emptyTab(String msg) {
  return Center(
    child: Column(
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        const Icon(Icons.search_off, color: AppColors.textMuted, size: 40),
        const SizedBox(height: 12),
        Text(msg, style: const TextStyle(color: AppColors.textSecondary)),
      ],
    ),
  );
}

Widget _liveBadge() {
  return Container(
    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
    decoration: BoxDecoration(
      color: Colors.red.withOpacity(0.15),
      borderRadius: BorderRadius.circular(6),
      border: Border.all(color: Colors.red.withOpacity(0.3)),
    ),
    child: const Text('LIVE', style: TextStyle(color: Color(0xFFF87171), fontSize: 10, fontWeight: FontWeight.bold)),
  );
}

String _compact(int n) {
  if (n >= 1000000) return '${(n / 1000000).toStringAsFixed(1)}M';
  if (n >= 1000)    return '${(n / 1000).toStringAsFixed(1)}K';
  return n.toString();
}
