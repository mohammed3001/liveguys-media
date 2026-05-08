import 'package:go_router/go_router.dart';

class NavigationService {
  NavigationService._();
  static final NavigationService instance = NavigationService._();

  GoRouter? _router;

  void setRouter(GoRouter router) => _router = router;
  void go(String location)   => _router?.go(location);
  void push(String location) => _router?.push(location);
}
