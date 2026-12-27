import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  runApp(const FreshlyCustomerApp());
}

const _swiggyOrange = Color(0xFFD11D12);
const _maroon = Color(0xFF9E160E);
const _gold = Color(0xFFFAF3E4);
const _cream = Color(0xFFFAF6EE);
const _espresso = Color(0xFF7A100A);
const String _localAppVersion = '2.2.0';
const int _localBuildCode = 3;

String defaultCustomerServerUrl() {
  const envUrl = String.fromEnvironment('API_BASE_URL');
  if (envUrl.isNotEmpty) return envUrl;
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.139.70.254:3000';
  }
  return 'http://127.0.0.1:3000';
}

List<String> candidateCustomerUrls(String current) {
  const envUrl = String.fromEnvironment('API_BASE_URL');
  return <String>{
    if (current.isNotEmpty) current,
    if (envUrl.isNotEmpty) envUrl,
    'http://10.139.70.254:3000',
    'http://10.0.2.2:3000',
    'http://127.0.0.1:3000',
  }.toList();
}

class FreshlyCustomerApp extends StatelessWidget {
  const FreshlyCustomerApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Freshly Cafe',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        useMaterial3: true,
        scaffoldBackgroundColor: _cream,
        colorScheme: ColorScheme.fromSeed(
          seedColor: _swiggyOrange,
          primary: _swiggyOrange,
          secondary: _maroon,
          surface: Colors.white,
        ),
        appBarTheme: const AppBarTheme(
          backgroundColor: _maroon,
          foregroundColor: _gold,
          elevation: 0,
        ),
      ),
      home: const CustomerShell(),
    );
  }
}

class CartLine {
  final int menuItemId;
  final String itemName;
  final String variantName;
  final List<String> addons;
  final String spiceLevel;
  final String sweetnessLevel;
  final String specialInstructions;
  final double unitPrice;
  int quantity;

  CartLine({
    required this.menuItemId,
    required this.itemName,
    this.variantName = '',
    this.addons = const [],
    this.spiceLevel = '',
    this.sweetnessLevel = '',
    this.specialInstructions = '',
    required this.unitPrice,
    this.quantity = 1,
  });

  Map<String, dynamic> toApiJson() => {
        'menuItemId': menuItemId,
        'variantName': variantName,
        'addons': addons,
        'spiceLevel': spiceLevel,
        'sweetnessLevel': sweetnessLevel,
        'specialInstructions': specialInstructions,
        'quantity': quantity,
      };
}

class CustomerShell extends StatefulWidget {
  const CustomerShell({super.key});

  @override
  State<CustomerShell> createState() => _CustomerShellState();
}

class _CustomerShellState extends State<CustomerShell> {
  int _tabIndex = 0;
  String _baseUrl = defaultCustomerServerUrl();
  String _token = '';
  Map<String, dynamic>? _customer;
  Map<String, dynamic> _settings = {};
  Map<String, dynamic>? _appUpdate;
  String _dismissedUpdateVersion = '';
  List<dynamic> _categories = [];
  List<dynamic> _items = [];
  List<dynamic> _orders = [];
  final List<CartLine> _cart = [];
  final Map<int, String> _knownStatuses = {};

  String _selectedCat = 'all';
  String _search = '';
  bool _vegOnly = false;
  bool _bestsellersOnly = false;
  String _fulfillmentMode = 'takeaway';
  String _paymentMethod = 'upi';
  final _tableCtrl = TextEditingController();
  final _addrCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();
  bool _loading = true;
  String? _error;
  Timer? _pollTimer;

  @override
  void initState() {
    super.initState();
    _init();
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    super.dispose();
  }

  Future<void> _init() async {
    final prefs = await SharedPreferences.getInstance();
    final savedUrl = prefs.getString('fc_customer_url');
    final savedToken = prefs.getString('fc_customer_token') ?? '';
    _dismissedUpdateVersion = prefs.getString('fc_dismissed_update') ?? '';
    if (savedUrl != null && savedUrl.isNotEmpty) {
      _baseUrl = savedUrl;
    }
    _token = savedToken;
    await _loadStore();
    _pollTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_customer != null && !_loading) {
        _pollOrderUpdates();
      }
    });
  }

  Map<String, String> _headers() {
    final h = <String, String>{'Content-Type': 'application/json'};
    if (_token.isNotEmpty) h['Authorization'] = 'Bearer $_token';
    return h;
  }

  Future<Map<String, dynamic>> _api(String path,
      {String method = 'GET',
      Map<String, dynamic>? body,
      String? overrideBase}) async {
    final base = overrideBase ?? _baseUrl;
    final uri = Uri.parse('$base$path');
    late http.Response res;
    if (method == 'POST') {
      res = await http
          .post(uri, headers: _headers(), body: jsonEncode(body ?? {}))
          .timeout(const Duration(seconds: 6));
    } else {
      res = await http
          .get(uri, headers: _headers())
          .timeout(const Duration(seconds: 5));
    }
    final Map<String, dynamic> data = res.body.isNotEmpty
        ? Map<String, dynamic>.from(jsonDecode(res.body) as Map)
        : <String, dynamic>{};
    if (res.statusCode < 200 || res.statusCode >= 300) {
      throw Exception(data['error'] ?? 'Request failed (${res.statusCode})');
    }
    return data;
  }

  Future<void> _pollOrderUpdates() async {
    try {
      final ord = await _api('/api/orders/my');
      final fresh = List<dynamic>.from(ord['orders'] ?? []);
      bool changed = fresh.length != _orders.length;
      for (final raw in fresh) {
        final o = raw as Map<String, dynamic>;
        final id = o['id'] as int;
        final st = o['status'].toString();
        if (_knownStatuses.containsKey(id) && _knownStatuses[id] != st) {
          changed = true;
          HapticFeedback.mediumImpact();
          SystemSound.play(SystemSoundType.alert);
          _toast(
            'Order ${o['orderNumber']} is now ${st.replaceAll('-', ' ').toUpperCase()}!',
          );
        }
        _knownStatuses[id] = st;
      }
      if (changed && mounted) {
        setState(() => _orders = fresh);
      }
    } catch (_) {}
  }

  Future<void> _loadStore() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      Map<String, dynamic>? boot;
      Object? lastErr;
      for (final candidate in candidateCustomerUrls(_baseUrl)) {
        try {
          boot = await _api('/api/bootstrap', overrideBase: candidate);
          if (_baseUrl != candidate) {
            _baseUrl = candidate;
            final prefs = await SharedPreferences.getInstance();
            await prefs.setString('fc_customer_url', candidate);
          }
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (boot == null) {
        throw lastErr ?? Exception('Unable to reach Freshly Cafe server');
      }
      final menu = await _api('/api/menu');
      _settings = Map<String, dynamic>.from(boot['settings'] ?? {});
      _appUpdate = boot['appUpdate'] != null
          ? Map<String, dynamic>.from(boot['appUpdate'] as Map)
          : null;
      _customer = boot['customer'] as Map<String, dynamic>?;
      _categories = List<dynamic>.from(menu['categories'] ?? []);
      _items = List<dynamic>.from(menu['items'] ?? []);
      if (_customer != null) {
        if (_addrCtrl.text.isEmpty && (_customer!['defaultAddress'] ?? '').toString().isNotEmpty) {
          _addrCtrl.text = _customer!['defaultAddress'].toString();
        }
        final ord = await _api('/api/orders/my');
        _orders = List<dynamic>.from(ord['orders'] ?? []);
        _knownStatuses.clear();
        for (final raw in _orders) {
          final o = raw as Map<String, dynamic>;
          _knownStatuses[o['id'] as int] = o['status'].toString();
        }
      } else {
        _orders = [];
        _knownStatuses.clear();
      }
    } catch (e) {
      _error = e.toString().replaceFirst('Exception: ', '');
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  bool get _hasNewAppUpdate {
    if (_appUpdate == null) return false;
    final remoteVer = (_appUpdate!['version'] ?? '').toString();
    final remoteBuild =
        int.tryParse((_appUpdate!['androidVersionCode'] ?? '1').toString()) ?? 1;
    final newer =
        remoteBuild > _localBuildCode || (remoteVer.isNotEmpty && remoteVer != _localAppVersion);
    return newer && remoteVer != _dismissedUpdateVersion;
  }

  Future<void> _dismissUpdateBanner() async {
    final ver = (_appUpdate?['version'] ?? '').toString();
    if (ver.isEmpty) return;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('fc_dismissed_update', ver);
    if (mounted) setState(() => _dismissedUpdateVersion = ver);
  }

  Future<void> _openWhatsNewDialog() async {
    final upd = _appUpdate;
    final remoteVer = (upd?['version'] ?? _localAppVersion).toString();
    final apkPath = (upd?['apkDownloadUrl'] ?? '/downloads/freshly-cafe-customer.apk').toString();
    final fullApkUrl = apkPath.startsWith('http') ? apkPath : '$_baseUrl$apkPath';
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Row(
          children: [
            const Icon(Icons.system_update, color: _swiggyOrange),
            const SizedBox(width: 8),
            Expanded(child: Text(upd?['title']?.toString() ?? 'Freshly Cafe App')),
          ],
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Installed: v$_localAppVersion (Build $_localBuildCode)'),
            Text('Latest Available: v$remoteVer (Build ${upd?['androidVersionCode'] ?? _localBuildCode})'),
            const SizedBox(height: 10),
            Text(
              upd?['notes']?.toString() ?? 'You are running Freshly Cafe!',
              style: const TextStyle(color: Colors.black87, fontSize: 13.5),
            ),
            const SizedBox(height: 12),
            SelectableText(
              fullApkUrl,
              style: const TextStyle(fontSize: 12, color: _maroon, fontWeight: FontWeight.w600),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
          FilledButton.icon(
            onPressed: () async {
              await Clipboard.setData(ClipboardData(text: fullApkUrl));
              if (ctx.mounted) Navigator.pop(ctx);
              _toast('APK link copied! Open it in Chrome to install update.');
            },
            icon: const Icon(Icons.copy, size: 16),
            label: const Text('Copy APK Link'),
          ),
        ],
      ),
    );
  }

  Widget _buildUpdateBanner() {
    if (!_hasNewAppUpdate || _appUpdate == null) return const SizedBox.shrink();
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 10, 12, 0),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: _gold,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _swiggyOrange, width: 1.6),
      ),
      child: Row(
        children: [
          const Icon(Icons.auto_awesome, color: _swiggyOrange),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  '${_appUpdate!['title'] ?? 'App Update Available'} (v${_appUpdate!['version']})',
                  style: const TextStyle(fontWeight: FontWeight.bold, fontSize: 13.5),
                ),
                const SizedBox(height: 2),
                Text(
                  (_appUpdate!['notes'] ?? 'Improvements are ready to download.').toString(),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, color: Colors.black87),
                ),
              ],
            ),
          ),
          TextButton(
            onPressed: _openWhatsNewDialog,
            child: const Text('Update'),
          ),
          IconButton(
            icon: const Icon(Icons.close, size: 18),
            onPressed: _dismissUpdateBanner,
          ),
        ],
      ),
    );
  }

  void _toast(String msg, {bool error = false}) {
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text(msg),
        backgroundColor: error ? _maroon : _espresso,
      ),
    );
  }

  Future<void> _openServerSettings() async {
    final ctrl = TextEditingController(text: _baseUrl);
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Server Connection'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'Customer API URL',
            hintText: 'http://10.139.70.254:3000',
          ),
        ),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx), child: const Text('Cancel')),
          FilledButton(
            onPressed: () async {
              final next = ctrl.text.trim().replaceAll(RegExp(r'/+$'), '');
              if (next.isNotEmpty) {
                final prefs = await SharedPreferences.getInstance();
                await prefs.setString('fc_customer_url', next);
                _baseUrl = next;
              }
              if (ctx.mounted) Navigator.pop(ctx);
              await _loadStore();
            },
            child: const Text('Save & Connect'),
          ),
        ],
      ),
    );
  }

  Future<void> _openAuthSheet() async {
    bool isRegister = false;
    final nameCtrl = TextEditingController();
    final phoneCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    final addrCtrl = TextEditingController();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 20, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text(
                  isRegister ? 'Create Customer Account' : 'Customer Sign In',
                  style: const TextStyle(
                      fontSize: 20, fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 12),
                SegmentedButton<bool>(
                  segments: const [
                    ButtonSegment(value: false, label: Text('Sign In')),
                    ButtonSegment(value: true, label: Text('Register')),
                  ],
                  selected: {isRegister},
                  onSelectionChanged: (v) =>
                      setModalState(() => isRegister = v.first),
                ),
                const SizedBox(height: 12),
                if (isRegister) ...[
                  TextField(
                      controller: nameCtrl,
                      decoration: const InputDecoration(labelText: 'Full Name')),
                  TextField(
                      controller: phoneCtrl,
                      keyboardType: TextInputType.phone,
                      decoration:
                          const InputDecoration(labelText: 'Phone Number')),
                ],
                TextField(
                    controller: emailCtrl,
                    keyboardType: TextInputType.emailAddress,
                    decoration: const InputDecoration(labelText: 'Email')),
                TextField(
                    controller: passCtrl,
                    obscureText: true,
                    decoration: const InputDecoration(labelText: 'Password')),
                if (isRegister)
                  TextField(
                      controller: addrCtrl,
                      decoration: const InputDecoration(
                          labelText: 'Delivery Address (optional)')),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: () async {
                    try {
                      final endpoint = isRegister
                          ? '/api/auth/customer/register'
                          : '/api/auth/customer/login';
                      final payload = isRegister
                          ? {
                              'name': nameCtrl.text.trim(),
                              'phone': phoneCtrl.text.trim(),
                              'email': emailCtrl.text.trim(),
                              'password': passCtrl.text,
                              'defaultAddress': addrCtrl.text.trim(),
                            }
                          : {
                              'email': emailCtrl.text.trim(),
                              'password': passCtrl.text,
                            };
                      final res =
                          await _api(endpoint, method: 'POST', body: payload);
                      final prefs = await SharedPreferences.getInstance();
                      _token = (res['token'] ?? '').toString();
                      await prefs.setString('fc_customer_token', _token);
                      _customer = res['user'] as Map<String, dynamic>?;
                      if (ctx.mounted) Navigator.pop(ctx);
                      await _loadStore();
                      _toast('Welcome, ${_customer?['name'] ?? 'Guest'}!');
                    } catch (e) {
                      _toast(e.toString().replaceFirst('Exception: ', ''),
                          error: true);
                    }
                  },
                  child: Text(isRegister ? 'Create Account' : 'Sign In'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openItemSheet(Map<String, dynamic> item) async {
    final variants = List<dynamic>.from(item['variants'] ?? []);
    final addons = List<dynamic>.from(item['addons'] ?? []);
    String chosenVariant =
        variants.isNotEmpty ? variants.first['name'].toString() : '';
    final chosenAddons = <String>{};
    int qty = 1;
    final noteCtrl = TextEditingController();

    double calcPrice() {
      double base = (item['price'] as num).toDouble();
      for (final v in variants) {
        if (v['name'] == chosenVariant) base = (v['price'] as num).toDouble();
      }
      for (final a in addons) {
        if (chosenAddons.contains(a['name'])) {
          base += (a['price'] as num).toDouble();
        }
      }
      return base;
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModalState) => Padding(
          padding: EdgeInsets.fromLTRB(
              20, 16, 20, MediaQuery.of(ctx).viewInsets.bottom + 20),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item['name'].toString(),
                    style: const TextStyle(
                        fontSize: 19, fontWeight: FontWeight.bold)),
                if ((item['description'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(item['description'].toString(),
                      style: const TextStyle(color: Colors.black54)),
                ],
                if (variants.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Text('Size / Variant',
                      style: TextStyle(fontWeight: FontWeight.bold)),
                  Wrap(
                    spacing: 8,
                    children: variants.map((v) {
                      final name = v['name'].toString();
                      return ChoiceChip(
                        label: Text('$name · ₹${v['price']}'),
                        selected: chosenVariant == name,
                        onSelected: (_) =>
                            setModalState(() => chosenVariant = name),
                      );
                    }).toList(),
                  ),
                ],
                if (addons.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  const Text('Add-ons',
                      style: TextStyle(fontWeight: FontWeight.bold)),
                  Wrap(
                    spacing: 8,
                    children: addons.map((a) {
                      final name = a['name'].toString();
                      return FilterChip(
                        label: Text('+ $name (₹${a['price']})'),
                        selected: chosenAddons.contains(name),
                        onSelected: (sel) => setModalState(() {
                          if (sel) {
                            chosenAddons.add(name);
                          } else {
                            chosenAddons.remove(name);
                          }
                        }),
                      );
                    }).toList(),
                  ),
                ],
                const SizedBox(height: 10),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(
                      labelText: 'Kitchen Note (optional)'),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    IconButton(
                        onPressed: qty > 1
                            ? () => setModalState(() => qty--)
                            : null,
                        icon: const Icon(Icons.remove_circle_outline)),
                    Text('$qty',
                        style: const TextStyle(
                            fontSize: 16, fontWeight: FontWeight.bold)),
                    IconButton(
                        onPressed: () => setModalState(() => qty++),
                        icon: const Icon(Icons.add_circle_outline)),
                    const Spacer(),
                    FilledButton(
                      onPressed: () {
                        final unit = calcPrice();
                        setState(() {
                          _cart.add(CartLine(
                            menuItemId: item['id'] as int,
                            itemName: item['name'].toString(),
                            variantName: chosenVariant,
                            addons: chosenAddons.toList(),
                            specialInstructions: noteCtrl.text.trim(),
                            unitPrice: unit,
                            quantity: qty,
                          ));
                        });
                        Navigator.pop(ctx);
                        _toast('Added $qty × ${item['name']}');
                      },
                      child: Text(
                          'Add · ₹${(calcPrice() * qty).toStringAsFixed(0)}'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildActiveTrackerBanner() {
    final active = _orders.cast<Map<String, dynamic>>().where((o) => [
          'pending',
          'confirmed',
          'preparing',
          'ready',
          'out-for-delivery'
        ].contains(o['status']));
    if (active.isEmpty) return const SizedBox.shrink();
    final o = active.first;
    final steps = o['fulfillmentType'] == 'delivery'
        ? ['pending', 'confirmed', 'preparing', 'out-for-delivery', 'completed']
        : ['pending', 'confirmed', 'preparing', 'ready', 'completed'];
    final idx = steps.indexOf(o['status'].toString());
    final progress = ((idx + 1) / steps.length).clamp(0.2, 1.0);

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 10, 12, 4),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: _swiggyOrange, width: 1.6),
      ),
      child: InkWell(
        onTap: () => setState(() => _tabIndex = 2),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  '${o['orderNumber']} • ${o['status'].toString().replaceAll('-', ' ').toUpperCase()}',
                  style: const TextStyle(
                      fontWeight: FontWeight.bold, color: _swiggyOrange),
                ),
                Text('Est ${o['estimatedMinutes']} mins',
                    style: const TextStyle(fontSize: 12, color: Colors.black54)),
              ],
            ),
            const SizedBox(height: 8),
            LinearProgressIndicator(
              value: progress,
              backgroundColor: const Color(0xFFFFEDE0),
              color: _swiggyOrange,
              minHeight: 6,
              borderRadius: BorderRadius.circular(8),
            ),
          ],
        ),
      ),
    );
  }

  Widget _vegIndicator(bool isVeg) {
    final c = isVeg ? const Color(0xFF1E874B) : _swiggyOrange;
    return Container(
      width: 15,
      height: 15,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(4),
        border: Border.all(color: c, width: 1.6),
      ),
      alignment: Alignment.center,
      child: Container(
        width: 7,
        height: 7,
        decoration: BoxDecoration(color: c, shape: BoxShape.circle),
      ),
    );
  }

  Widget _buildHeroCard() {
    final accepting = _settings['acceptingOrders'] != 'false';
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 10, 12, 8),
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          colors: [_espresso, _maroon, _swiggyOrange],
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
        ),
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: _gold.withOpacity(0.55), width: 1.5),
        boxShadow: [
          BoxShadow(
            color: _maroon.withOpacity(0.28),
            blurRadius: 16,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(
                  color: _gold.withOpacity(0.2),
                  borderRadius: BorderRadius.circular(999),
                  border: Border.all(color: _gold.withOpacity(0.45)),
                ),
                child: const Text(
                  '★ 4.5 Rated • Direct Kitchen',
                  style: TextStyle(color: _gold, fontSize: 11, fontWeight: FontWeight.w800),
                ),
              ),
              const Spacer(),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
                decoration: BoxDecoration(
                  color: accepting ? const Color(0xFF1E874B) : Colors.black54,
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  accepting ? '● OPEN NOW' : 'PAUSED',
                  style: const TextStyle(color: Colors.white, fontSize: 10.5, fontWeight: FontWeight.bold),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          const Text(
            'Freshly Cafe • Kandlur',
            style: TextStyle(color: Colors.white, fontSize: 20, fontWeight: FontWeight.w900),
          ),
          const SizedBox(height: 3),
          Text(
            'Al Faham • Shawarma • Pizza • Falooda • ${(_settings['regularHours'] ?? '12 PM – 11 PM')}',
            style: TextStyle(color: _gold.withOpacity(0.92), fontSize: 12),
          ),
          const SizedBox(height: 12),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: const [
                ['takeaway', '🛍 Takeaway'],
                ['dine-in', '🍽 Dine-In'],
                ['drive-through', '🚗 Drive-Thru'],
                ['delivery', '🛵 Delivery'],
              ].map((pair) {
                final active = _fulfillmentMode == pair[0];
                return Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: GestureDetector(
                    onTap: () => setState(() => _fulfillmentMode = pair[0]),
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                      decoration: BoxDecoration(
                        color: active ? _gold : Colors.white.withOpacity(0.14),
                        borderRadius: BorderRadius.circular(999),
                      ),
                      child: Text(
                        pair[1],
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                          color: active ? _espresso : Colors.white,
                        ),
                      ),
                    ),
                  ),
                );
              }).toList(),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildDishCard(Map<String, dynamic> item) {
    final imgUrl = '$_baseUrl${item['imageUrl']}';
    final available = item['isAvailable'] == true;
    final inCart = _cart
        .where((c) => c.menuItemId == item['id'])
        .fold<int>(0, (s, c) => s + c.quantity);
    final variants = List<dynamic>.from(item['variants'] ?? []);
    final priceText = variants.isNotEmpty
        ? '₹${variants.first['price']}+'
        : '₹${item['price']}';

    return Container(
      margin: const EdgeInsets.fromLTRB(12, 0, 12, 12),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: const Color(0xFFECD9D3)),
        boxShadow: [
          BoxShadow(
            color: _espresso.withOpacity(0.06),
            blurRadius: 10,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    _vegIndicator(item['isVeg'] == true),
                    const SizedBox(width: 6),
                    if (item['isPopular'] == true)
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: const Color(0xFFFDECE9),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Text(
                          '★ Bestseller',
                          style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.w800, color: _maroon),
                        ),
                      ),
                    if (!available) ...[
                      const SizedBox(width: 6),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
                        decoration: BoxDecoration(
                          color: Colors.black12,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Text('Sold Out', style: TextStyle(fontSize: 10.5, fontWeight: FontWeight.bold)),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  item['name'].toString(),
                  style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w800, color: Color(0xFF2A1411)),
                ),
                const SizedBox(height: 3),
                Text(
                  priceText,
                  style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w900, color: _maroon),
                ),
                if ((item['description'] ?? '').toString().isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    item['description'].toString(),
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: Color(0xFF755852)),
                  ),
                ],
                const SizedBox(height: 6),
                Text(
                  '⏱ ${item['prepMinutes'] ?? 12} mins',
                  style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Colors.black45),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          Column(
            children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(14),
                child: Container(
                  width: 96,
                  height: 88,
                  color: _cream,
                  child: Image.network(
                    imgUrl,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => const Icon(Icons.fastfood, color: _maroon, size: 32),
                  ),
                ),
              ),
              const SizedBox(height: 6),
              SizedBox(
                width: 96,
                height: 34,
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    padding: EdgeInsets.zero,
                    backgroundColor: available ? _swiggyOrange : Colors.grey.shade300,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                  ),
                  onPressed: available ? () => _openItemSheet(item) : null,
                  child: Text(
                    inCart > 0 ? 'Added ($inCart) +' : 'ADD +',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w900,
                      color: available ? Colors.white : Colors.black45,
                    ),
                  ),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildMenuTab() {
    final filtered = _items.where((it) {
      if (_selectedCat != 'all' && it['categorySlug'] != _selectedCat) {
        return false;
      }
      if (_vegOnly && it['isVeg'] != true) return false;
      if (_bestsellersOnly && it['isPopular'] != true) return false;
      if (_search.isNotEmpty) {
        final q = _search.toLowerCase();
        final hay =
            '${it['name']} ${it['categoryName']} ${it['description']}'
                .toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }).toList();

    final listWidgets = <Widget>[
      _buildUpdateBanner(),
      _buildActiveTrackerBanner(),
      _buildHeroCard(),
      Padding(
        padding: const EdgeInsets.fromLTRB(12, 4, 12, 10),
        child: Row(
          children: [
            Expanded(
              child: Container(
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(28),
                  border: Border.all(color: const Color(0xFFECD9D3)),
                  boxShadow: [
                    BoxShadow(
                      color: _espresso.withOpacity(0.05),
                      blurRadius: 8,
                      offset: const Offset(0, 2),
                    ),
                  ],
                ),
                child: TextField(
                  decoration: const InputDecoration(
                    hintText: 'Search Al Faham, Shawarma, Falooda...',
                    prefixIcon: Icon(Icons.search, color: _maroon),
                    border: InputBorder.none,
                    contentPadding: EdgeInsets.symmetric(vertical: 12, horizontal: 14),
                  ),
                  onChanged: (v) => setState(() => _search = v),
                ),
              ),
            ),
            const SizedBox(width: 8),
            FilterChip(
              label: const Text('Veg'),
              selected: _vegOnly,
              onSelected: (v) => setState(() => _vegOnly = v),
            ),
            const SizedBox(width: 6),
            FilterChip(
              label: const Text('★ Top'),
              selected: _bestsellersOnly,
              onSelected: (v) => setState(() => _bestsellersOnly = v),
            ),
          ],
        ),
      ),
      SizedBox(
        height: 92,
        child: ListView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          children: [
            _buildCategoryStoryTile(
              slug: 'all',
              label: 'All (${_items.length})',
              icon: '🍽️',
              imgUrl: null,
            ),
            ..._categories.map((c) {
              final slug = c['slug'].toString();
              final match = _items.cast<Map<String, dynamic>>().where((m) => m['categorySlug'] == slug).toList();
              return _buildCategoryStoryTile(
                slug: slug,
                label: c['name'].toString(),
                icon: c['icon'].toString(),
                imgUrl: match.isNotEmpty ? '$_baseUrl${match.first['imageUrl']}' : null,
              );
            }),
          ],
        ),
      ),
      const SizedBox(height: 6),
    ];

    if (filtered.isEmpty) {
      listWidgets.add(
        const Padding(
          padding: EdgeInsets.symmetric(vertical: 48),
          child: Center(child: Text('No matching menu items', style: TextStyle(fontWeight: FontWeight.w600))),
        ),
      );
    } else {
      for (final c in _categories) {
        final slug = c['slug'].toString();
        final catItems = filtered.where((m) => m['categorySlug'] == slug).toList();
        if (catItems.isEmpty) continue;
        listWidgets.add(
          Container(
            margin: const EdgeInsets.fromLTRB(12, 8, 12, 10),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(
              color: const Color(0xFFFDECE9),
              borderRadius: BorderRadius.circular(12),
              border: const Border(left: BorderSide(color: _swiggyOrange, width: 4)),
            ),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  '${c['icon']} ${c['name']}',
                  style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900, color: _espresso),
                ),
                Text(
                  '${catItems.length} dishes',
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _maroon),
                ),
              ],
            ),
          ),
        );
        for (final it in catItems) {
          listWidgets.add(_buildDishCard(it as Map<String, dynamic>));
        }
      }
    }

    final totalCount = _cart.fold<int>(0, (s, i) => s + i.quantity);
    final totalAmt = _cart.fold<double>(0, (s, i) => s + i.unitPrice * i.quantity);

    return Stack(
      children: [
        RefreshIndicator(
          onRefresh: _loadStore,
          child: ListView(
            padding: EdgeInsets.only(bottom: _cart.isNotEmpty ? 84 : 18),
            children: listWidgets,
          ),
        ),
        if (_cart.isNotEmpty)
          Positioned(
            left: 12,
            right: 12,
            bottom: 10,
            child: Material(
              color: _maroon,
              borderRadius: BorderRadius.circular(16),
              elevation: 6,
              child: InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () => setState(() => _tabIndex = 1),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                  child: Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        '$totalCount item(s) • ₹${totalAmt.toStringAsFixed(0)}',
                        style: const TextStyle(color: _gold, fontWeight: FontWeight.w900, fontSize: 15),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                        decoration: BoxDecoration(
                          color: _gold,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Text(
                          'View Cart →',
                          style: TextStyle(color: _espresso, fontWeight: FontWeight.w900, fontSize: 12.5),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildCategoryStoryTile({
    required String slug,
    required String label,
    required String icon,
    String? imgUrl,
  }) {
    final active = _selectedCat == slug;
    return GestureDetector(
      onTap: () => setState(() => _selectedCat = slug),
      child: Container(
        width: 78,
        margin: const EdgeInsets.only(right: 8),
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        decoration: BoxDecoration(
          color: active ? const Color(0xFFFDECE9) : Colors.white,
          borderRadius: BorderRadius.circular(14),
          border: Border.all(
            color: active ? _swiggyOrange : const Color(0xFFECD9D3),
            width: active ? 1.8 : 1,
          ),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: _cream,
                border: Border.all(color: active ? _swiggyOrange : const Color(0xFFECD9D3), width: 1.5),
              ),
              clipBehavior: Clip.antiAlias,
              child: imgUrl != null
                  ? Image.network(imgUrl, fit: BoxFit.cover, errorBuilder: (_, __, ___) => Center(child: Text(icon)))
                  : Center(child: Text(icon, style: const TextStyle(fontSize: 20))),
            ),
            const SizedBox(height: 5),
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 10.5,
                fontWeight: active ? FontWeight.w900 : FontWeight.w700,
                color: active ? _maroon : const Color(0xFF2A1411),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildCartTab() {
    if (_cart.isEmpty) {
      return Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(Icons.shopping_bag_outlined, size: 54, color: _maroon),
              const SizedBox(height: 12),
              const Text('Your cart is empty', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800)),
              const SizedBox(height: 6),
              const Text('Explore Al Faham, Shawarma, Pizzas & Falooda!', style: TextStyle(color: Colors.black54)),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () => setState(() => _tabIndex = 0),
                child: const Text('Browse Menu'),
              ),
            ],
          ),
        ),
      );
    }
    final subtotal = _cart.fold<double>(0, (sum, line) => sum + line.unitPrice * line.quantity);
    final deliveryFeeSetting = double.tryParse((_settings['deliveryFee'] ?? '30').toString()) ?? 30;
    final freeAboveSetting = double.tryParse((_settings['freeDeliveryAbove'] ?? '500').toString()) ?? 500;
    final deliveryFee = _fulfillmentMode == 'delivery' && subtotal < freeAboveSetting ? deliveryFeeSetting : 0.0;
    final grandTotal = subtotal + deliveryFee;

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        Container(
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFECD9D3)),
          ),
          child: Column(
            children: _cart.asMap().entries.map((entry) {
              final i = entry.key;
              final line = entry.value;
              return Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(line.itemName, style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 14.5)),
                          if (line.variantName.isNotEmpty || line.addons.isNotEmpty)
                            Text(
                              [if (line.variantName.isNotEmpty) line.variantName, ...line.addons].join(' • '),
                              style: const TextStyle(fontSize: 12, color: Colors.black54),
                            ),
                          Text(
                            '₹${(line.unitPrice * line.quantity).toStringAsFixed(0)}',
                            style: const TextStyle(fontWeight: FontWeight.w800, color: _maroon, fontSize: 13),
                          ),
                        ],
                      ),
                    ),
                    Container(
                      decoration: BoxDecoration(
                        color: const Color(0xFFFDECE9),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: _swiggyOrange.withOpacity(0.4)),
                      ),
                      child: Row(
                        children: [
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(Icons.remove, size: 17, color: _maroon),
                            onPressed: () {
                              setState(() {
                                if (line.quantity > 1) {
                                  line.quantity -= 1;
                                } else {
                                  _cart.removeAt(i);
                                }
                              });
                            },
                          ),
                          Text('${line.quantity}', style: const TextStyle(fontWeight: FontWeight.w900)),
                          IconButton(
                            visualDensity: VisualDensity.compact,
                            icon: const Icon(Icons.add, size: 17, color: _maroon),
                            onPressed: () => setState(() => line.quantity += 1),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }).toList(),
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(18),
            border: Border.all(color: const Color(0xFFECD9D3)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('How would you like your order?', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              const SizedBox(height: 10),
              Wrap(
                spacing: 8,
                runSpacing: 8,
                children: const [
                  ['takeaway', '🛍 Takeaway'],
                  ['dine-in', '🍽 Dine-In'],
                  ['drive-through', '🚗 Drive-Thru'],
                  ['delivery', '🛵 Delivery'],
                ].map((pair) {
                  final active = _fulfillmentMode == pair[0];
                  return ChoiceChip(
                    label: Text(pair[1], style: TextStyle(fontWeight: FontWeight.w700, color: active ? Colors.white : Colors.black87)),
                    selected: active,
                    selectedColor: _swiggyOrange,
                    onSelected: (_) => setState(() => _fulfillmentMode = pair[0]),
                  );
                }).toList(),
              ),
              if (_fulfillmentMode == 'dine-in') ...[
                const SizedBox(height: 10),
                TextField(
                  controller: _tableCtrl,
                  decoration: InputDecoration(
                    hintText: 'Enter Table Number (e.g. T4)',
                    filled: true,
                    fillColor: _cream,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                  ),
                ),
              ],
              if (_fulfillmentMode == 'delivery') ...[
                const SizedBox(height: 10),
                TextField(
                  controller: _addrCtrl,
                  decoration: InputDecoration(
                    hintText: 'Delivery Address (Kavradi / Kandlur)',
                    filled: true,
                    fillColor: _cream,
                    border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                  ),
                ),
              ],
              const SizedBox(height: 12),
              const Text('Payment Method', style: TextStyle(fontWeight: FontWeight.w800, fontSize: 14)),
              const SizedBox(height: 8),
              Wrap(
                spacing: 8,
                children: const [
                  ['upi', '📱 UPI'],
                  ['cash', '💵 Cash at Counter'],
                  ['card', '💳 Card'],
                ].map((pair) {
                  final active = _paymentMethod == pair[0];
                  return ChoiceChip(
                    label: Text(pair[1], style: TextStyle(fontWeight: FontWeight.w700, color: active ? Colors.white : Colors.black87)),
                    selected: active,
                    selectedColor: _maroon,
                    onSelected: (_) => setState(() => _paymentMethod = pair[0]),
                  );
                }).toList(),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _notesCtrl,
                decoration: InputDecoration(
                  hintText: 'Cooking instructions or notes (optional)',
                  filled: true,
                  fillColor: _cream,
                  border: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: BorderSide.none),
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: const Color(0xFFFDECE9),
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: _swiggyOrange.withOpacity(0.4)),
          ),
          child: Column(
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [const Text('Item Subtotal'), Text('₹${subtotal.toStringAsFixed(0)}', style: const TextStyle(fontWeight: FontWeight.w700))],
              ),
              if (_fulfillmentMode == 'delivery') ...[
                const SizedBox(height: 4),
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [const Text('Delivery Fee'), Text(deliveryFee == 0 ? 'FREE' : '₹${deliveryFee.toStringAsFixed(0)}', style: const TextStyle(fontWeight: FontWeight.w700))],
                ),
              ],
              const Divider(height: 16),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('To Pay', style: TextStyle(fontSize: 17, fontWeight: FontWeight.w900)),
                  Text('₹${grandTotal.toStringAsFixed(0)}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: _maroon)),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 14),
        SizedBox(
          height: 50,
          child: FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: _swiggyOrange,
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
            ),
            onPressed: () async {
              if (_customer == null) {
                await _openAuthSheet();
                return;
              }
              try {
                final res = await _api('/api/orders', method: 'POST', body: {
                  'fulfillmentType': _fulfillmentMode,
                  'paymentMethod': _paymentMethod,
                  'tableNumber': _tableCtrl.text.trim(),
                  'deliveryAddress': _addrCtrl.text.trim(),
                  'notes': _notesCtrl.text.trim(),
                  'items': _cart.map((e) => e.toApiJson()).toList(),
                });
                final order = res['order'] as Map<String, dynamic>;
                setState(() {
                  _cart.clear();
                  _notesCtrl.clear();
                  _orders.insert(0, order);
                  _knownStatuses[order['id'] as int] = order['status'].toString();
                  _tabIndex = 2;
                });
                _toast('Order ${order['orderNumber']} placed!');
              } catch (e) {
                _toast(e.toString().replaceFirst('Exception: ', ''), error: true);
              }
            },
            child: Text(
              _customer == null ? 'Sign In & Place Order · ₹${grandTotal.toStringAsFixed(0)}' : 'Place Order · ₹${grandTotal.toStringAsFixed(0)} →',
              style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w900),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildOrdersTab() {
    if (_customer == null) {
      return Center(
        child: FilledButton(
          onPressed: _openAuthSheet,
          child: const Text('Sign In to View Orders'),
        ),
      );
    }
    if (_orders.isEmpty) {
      return RefreshIndicator(
        onRefresh: _loadStore,
        child: ListView(
          children: const [
            SizedBox(height: 140),
            Center(child: Text('No orders yet')),
          ],
        ),
      );
    }
    return RefreshIndicator(
      onRefresh: _loadStore,
      child: ListView.builder(
        padding: const EdgeInsets.all(12),
        itemCount: _orders.length,
        itemBuilder: (ctx, i) {
          final o = _orders[i] as Map<String, dynamic>;
          final steps = o['fulfillmentType'] == 'delivery'
              ? ['pending', 'confirmed', 'preparing', 'out-for-delivery', 'completed']
              : ['pending', 'confirmed', 'preparing', 'ready', 'completed'];
          final idx = steps.indexOf(o['status'].toString());
          final progress = idx < 0 ? 0.0 : ((idx + 1) / steps.length);

          return Card(
            margin: const EdgeInsets.only(bottom: 10),
            child: Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        '${o['orderNumber']} • ${o['status'].toString().replaceAll('-', ' ').toUpperCase()}',
                        style: const TextStyle(fontWeight: FontWeight.bold),
                      ),
                      Text('₹${o['total']}',
                          style: const TextStyle(fontWeight: FontWeight.bold)),
                    ],
                  ),
                  const SizedBox(height: 4),
                  Text(
                      '${o['fulfillmentType']} • Est ${o['estimatedMinutes']} mins',
                      style: const TextStyle(fontSize: 12, color: Colors.black54)),
                  if (o['status'] != 'cancelled') ...[
                    const SizedBox(height: 8),
                    LinearProgressIndicator(
                      value: progress,
                      color: _swiggyOrange,
                      backgroundColor: const Color(0xFFFFEDE0),
                      minHeight: 6,
                      borderRadius: BorderRadius.circular(8),
                    ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final totalCartItems = _cart.fold<int>(0, (s, l) => s + l.quantity);
    return Scaffold(
      appBar: AppBar(
        title: Row(
          children: [
            CircleAvatar(
              radius: 16,
              backgroundColor: _gold,
              backgroundImage: NetworkImage('$_baseUrl/images/logo.png'),
              onBackgroundImageError: (_, __) {},
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                (_settings['cafeName'] ?? 'Freshly Cafe').toString(),
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: Badge(
              isLabelVisible: _hasNewAppUpdate,
              child: const Icon(Icons.system_update_alt),
            ),
            tooltip: 'App Version & Updates',
            onPressed: _openWhatsNewDialog,
          ),
          IconButton(
            icon: const Icon(Icons.dns_outlined),
            tooltip: 'Server URL',
            onPressed: _openServerSettings,
          ),
          IconButton(
            icon: Icon(_customer != null ? Icons.verified_user : Icons.login),
            tooltip: _customer != null ? 'Signed In' : 'Sign In',
            onPressed: _customer != null
                ? () async {
                    await _api('/api/auth/customer/logout', method: 'POST');
                    final prefs = await SharedPreferences.getInstance();
                    await prefs.remove('fc_customer_token');
                    setState(() {
                      _token = '';
                      _customer = null;
                      _orders = [];
                      _knownStatuses.clear();
                    });
                    _toast('Signed out');
                  }
                : _openAuthSheet,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? Center(
                  child: Padding(
                    padding: const EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        const Icon(Icons.wifi_off_rounded,
                            size: 48, color: _maroon),
                        const SizedBox(height: 12),
                        const Text(
                          'Cannot reach Freshly Cafe server',
                          style: TextStyle(
                              fontSize: 18, fontWeight: FontWeight.bold),
                          textAlign: TextAlign.center,
                        ),
                        const SizedBox(height: 8),
                        Text(
                          'Current URL: $_baseUrl\n\n$_error',
                          textAlign: TextAlign.center,
                          style: const TextStyle(
                              fontSize: 13, color: Colors.black54),
                        ),
                        const SizedBox(height: 16),
                        Wrap(
                          spacing: 10,
                          runSpacing: 8,
                          alignment: WrapAlignment.center,
                          children: [
                            FilledButton(
                                onPressed: _loadStore,
                                child: const Text('Retry')),
                            OutlinedButton(
                                onPressed: _openServerSettings,
                                child: const Text('Set Server URL')),
                          ],
                        ),
                      ],
                    ),
                  ),
                )
              : IndexedStack(
                  index: _tabIndex,
                  children: [
                    _buildMenuTab(),
                    _buildCartTab(),
                    _buildOrdersTab(),
                  ],
                ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _tabIndex,
        onDestinationSelected: (i) => setState(() => _tabIndex = i),
        destinations: [
          const NavigationDestination(
              icon: Icon(Icons.restaurant_menu), label: 'Menu'),
          NavigationDestination(
              icon: Badge(
                isLabelVisible: totalCartItems > 0,
                label: Text('$totalCartItems'),
                child: const Icon(Icons.shopping_bag_outlined),
              ),
              label: 'Cart'),
          const NavigationDestination(
              icon: Icon(Icons.receipt_long), label: 'Orders'),
        ],
      ),
    );
  }
}
