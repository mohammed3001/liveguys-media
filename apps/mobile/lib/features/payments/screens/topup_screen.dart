import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:webview_flutter/webview_flutter.dart';

import '../../../core/network/api_client.dart';

const _kPackages = [
  _CreditPackage(credits: 100,  priceUsd: 1.99,  label: '100 Credits'),
  _CreditPackage(credits: 500,  priceUsd: 8.99,  label: '500 Credits'),
  _CreditPackage(credits: 1000, priceUsd: 16.99, label: '1,000 Credits', badge: 'Popular'),
  _CreditPackage(credits: 2500, priceUsd: 39.99, label: '2,500 Credits'),
  _CreditPackage(credits: 5000, priceUsd: 74.99, label: '5,000 Credits', badge: 'Best value'),
];

class _CreditPackage {
  final int    credits;
  final double priceUsd;
  final String label;
  final String? badge;
  const _CreditPackage({required this.credits, required this.priceUsd, required this.label, this.badge});
}

class TopUpScreen extends StatefulWidget {
  const TopUpScreen({super.key});

  @override
  State<TopUpScreen> createState() => _TopUpScreenState();
}

class _TopUpScreenState extends State<TopUpScreen> {
  int     _selected = 2;
  bool    _loading  = false;
  String? _error;

  Future<void> _initiate() async {
    if (_loading) return;
    final pkg = _kPackages[_selected];
    setState(() { _loading = true; _error = null; });
    try {
      final res = await ApiClient.instance.dio.post<Map<String, dynamic>>(
        '/api/payments/initiate',
        data: {
          'operationType': 'topup',
          'amount':        pkg.priceUsd,
          'currency':      'USD',
          'redirectUrl':   'liveguys://payment-return',
          'metadata':      {'credits': pkg.credits},
        },
      );
      final data        = res.data?['data'] as Map<String, dynamic>?;
      final redirectUrl = data?['redirectUrl'] as String?;
      if (!mounted) return;

      bool? success;
      if (redirectUrl != null && redirectUrl.isNotEmpty) {
        success = await Navigator.push<bool?>(
          context,
          MaterialPageRoute<bool?>(
            builder: (_) => _PaymentWebView(url: redirectUrl, credits: pkg.credits),
          ),
        );
      } else {
        // Gateway returns no redirect — may be a wallet debit
        success = true;
      }

      if (!mounted) return;
      if (success == true) {
        await _showSuccess(pkg);
      } else if (success == false) {
        setState(() => _error = 'Payment was cancelled.');
      }
    } catch (e) {
      if (mounted) setState(() => _error = 'Payment failed. Please try again.');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _showSuccess(_CreditPackage pkg) async {
    await showDialog<void>(
      context: context,
      barrierDismissible: false,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF111111),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(height: 8),
            const Icon(Icons.check_circle, color: Color(0xFF10B981), size: 56),
            const SizedBox(height: 16),
            const Text('Payment successful!', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
            const SizedBox(height: 8),
            Text(
              '${pkg.credits} credits have been added to your wallet.',
              style: const TextStyle(color: Colors.grey, fontSize: 14),
              textAlign: TextAlign.center,
            ),
            const SizedBox(height: 24),
            SizedBox(
              width: double.infinity,
              height: 48,
              child: ElevatedButton(
                onPressed: () {
                  Navigator.pop(context);
                  // Pop TopUpScreen back to wallet with refresh signal
                  if (context.canPop()) context.pop(true);
                },
                style: ElevatedButton.styleFrom(
                  backgroundColor: const Color(0xFFE63946),
                  foregroundColor: Colors.white,
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                ),
                child: const Text('Back to wallet', style: TextStyle(fontWeight: FontWeight.w600)),
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        leading: IconButton(
          icon: const Icon(Icons.arrow_back, color: Colors.white),
          onPressed: _loading ? null : () => context.pop(),
        ),
        title: const Text('Top Up Credits', style: TextStyle(color: Colors.white)),
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text('Select a package', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.bold)),
                    const SizedBox(height: 8),
                    const Text(
                      'Credits are used to send gifts, unlock PPV content, and subscribe to creators.',
                      style: TextStyle(color: Colors.grey, fontSize: 13),
                    ),
                    const SizedBox(height: 20),
                    ...List.generate(_kPackages.length, (i) {
                      final pkg      = _kPackages[i];
                      final selected = i == _selected;
                      return GestureDetector(
                        onTap: _loading ? null : () => setState(() => _selected = i),
                        child: AnimatedContainer(
                          duration: const Duration(milliseconds: 150),
                          margin: const EdgeInsets.only(bottom: 10),
                          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                          decoration: BoxDecoration(
                            color:        selected ? const Color(0xFFE63946).withValues(alpha: 0.12) : const Color(0xFF111111),
                            borderRadius: BorderRadius.circular(14),
                            border: Border.all(
                              color: selected ? const Color(0xFFE63946) : const Color(0xFF222222),
                              width: selected ? 1.5 : 1,
                            ),
                          ),
                          child: Row(
                            children: [
                              Icon(Icons.stars, color: selected ? const Color(0xFFE63946) : Colors.grey, size: 28),
                              const SizedBox(width: 14),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Text(pkg.label, style: TextStyle(
                                          color:      selected ? Colors.white : Colors.white70,
                                          fontSize:   15,
                                          fontWeight: FontWeight.w600,
                                        )),
                                        if (pkg.badge != null) ...[
                                          const SizedBox(width: 8),
                                          Container(
                                            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                                            decoration: BoxDecoration(color: const Color(0xFFE63946), borderRadius: BorderRadius.circular(4)),
                                            child: Text(pkg.badge!, style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.bold)),
                                          ),
                                        ],
                                      ],
                                    ),
                                    Text('\$${pkg.priceUsd.toStringAsFixed(2)} USD', style: const TextStyle(color: Colors.grey, fontSize: 12)),
                                  ],
                                ),
                              ),
                              if (selected) const Icon(Icons.check_circle, color: Color(0xFFE63946), size: 22),
                            ],
                          ),
                        ),
                      );
                    }),
                    if (_error != null) ...[
                      const SizedBox(height: 12),
                      Container(
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(
                          color:        Colors.red.withValues(alpha: 0.1),
                          borderRadius: BorderRadius.circular(8),
                          border:       Border.all(color: Colors.red.withValues(alpha: 0.3)),
                        ),
                        child: Row(
                          children: [
                            const Icon(Icons.error_outline, color: Colors.red, size: 16),
                            const SizedBox(width: 8),
                            Expanded(child: Text(_error!, style: const TextStyle(color: Colors.red, fontSize: 13))),
                          ],
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 0, 16, 24),
              child: SizedBox(
                width: double.infinity,
                height: 52,
                child: ElevatedButton(
                  onPressed: _loading ? null : _initiate,
                  style: ElevatedButton.styleFrom(
                    backgroundColor: const Color(0xFFE63946),
                    foregroundColor: Colors.white,
                    disabledBackgroundColor: const Color(0xFFE63946).withValues(alpha: 0.5),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  ),
                  child: _loading
                      ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(color: Colors.white, strokeWidth: 2))
                      : Text('Pay \$${_kPackages[_selected].priceUsd.toStringAsFixed(2)}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _PaymentWebView extends StatefulWidget {
  final String url;
  final int    credits;
  const _PaymentWebView({required this.url, required this.credits});

  @override
  State<_PaymentWebView> createState() => _PaymentWebViewState();
}

class _PaymentWebViewState extends State<_PaymentWebView> {
  late final WebViewController _ctrl;
  bool _done    = false;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _ctrl = WebViewController()
      ..setJavaScriptMode(JavaScriptMode.unrestricted)
      ..setNavigationDelegate(NavigationDelegate(
        onPageStarted: (_) { if (mounted) setState(() => _loading = true); },
        onPageFinished: (_) { if (mounted) setState(() => _loading = false); },
        onWebResourceError: (_) { if (mounted) setState(() => _loading = false); },
        onNavigationRequest: (req) {
          if (req.url.startsWith('liveguys://payment-return') && !_done) {
            _done = true;
            final uri = Uri.parse(req.url);
            final cancelled = uri.queryParameters['status'] == 'cancel';
            Navigator.pop(context, !cancelled);
            return NavigationDecision.prevent;
          }
          return NavigationDecision.navigate;
        },
      ))
      ..loadRequest(Uri.parse(widget.url));
  }

  Future<bool> _onWillPop() async {
    if (_done) return true;
    final leave = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        backgroundColor: const Color(0xFF111111),
        title:   const Text('Cancel payment?', style: TextStyle(color: Colors.white)),
        content: const Text('Your payment has not been completed yet.', style: TextStyle(color: Colors.grey)),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Stay', style: TextStyle(color: Colors.grey))),
          TextButton(onPressed: () => Navigator.pop(context, true),  child: const Text('Leave', style: TextStyle(color: Colors.red))),
        ],
      ),
    );
    return leave == true;
  }

  @override
  Widget build(BuildContext context) {
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await _onWillPop()) {
          if (context.mounted) Navigator.pop(context, false);
        }
      },
      child: Scaffold(
        backgroundColor: Colors.black,
        appBar: AppBar(
          backgroundColor: Colors.black,
          title: const Text('Secure Payment', style: TextStyle(color: Colors.white, fontSize: 16)),
          leading: IconButton(
            icon: const Icon(Icons.close, color: Colors.white),
            onPressed: () async {
              if (await _onWillPop() && context.mounted) Navigator.pop(context, false);
            },
          ),
        ),
        body: Stack(
          children: [
            WebViewWidget(controller: _ctrl),
            if (_loading)
              const Positioned.fill(
                child: ColoredBox(
                  color: Colors.black54,
                  child: Center(child: CircularProgressIndicator(color: Color(0xFFE63946))),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
