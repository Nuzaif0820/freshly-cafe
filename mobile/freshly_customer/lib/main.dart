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
const String _localAppVersion = '2.1.0';
const int _localBuildCode = 2;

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

  Widget _buildMenuTab() {
    final filtered = _items.where((it) {
      if (_selectedCat != 'all' && it['categorySlug'] != _selectedCat) {
        return false;
      }
      if (_vegOnly && it['isVeg'] != true) return false;
      if (_search.isNotEmpty) {
        final q = _search.toLowerCase();
        final hay =
            '${it['name']} ${it['categoryName']} ${it['description']}'
                .toLowerCase();
        if (!hay.contains(q)) return false;
      }
      return true;
    }).toList();

    return Column(
      children: [
        _buildUpdateBanner(),
        _buildActiveTrackerBanner(),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 6),
          child: Row(
            children: [
              Expanded(
                child: TextField(
                  decoration: InputDecoration(
                    hintText: 'Search Al Faham, Shawarma, Falooda...',
                    prefixIcon: const Icon(Icons.search),
                    filled: true,
                    fillColor: Colors.white,
                    contentPadding: const EdgeInsets.symmetric(vertical: 0),
                    border: OutlineInputBorder(
                        borderRadius: BorderRadius.circular(12)),
                  ),
                  onChanged: (v) => setState(() => _search = v),
                ),
              ),
              const SizedBox(width: 8),
              FilterChip(
                label: const Text('Veg'),
                selected: _vegOnly,
                onSelected: (v) => setState(() => _vegOnly = v),
              ),
            ],
          ),
        ),
        SizedBox(
          height: 44,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            children: [
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(
                  label: Text('All (${_items.length})'),
                  selected: _selectedCat == 'all',
                  onSelected: (_) => setState(() => _selectedCat = 'all'),
                ),
              ),
              ..._categories.map((c) => Padding(
                    padding: const EdgeInsets.only(right: 6),
                    child: ChoiceChip(
                      label: Text('${c['icon']} ${c['name']}'),
                      selected: _selectedCat == c['slug'],
                      onSelected: (_) =>
                          setState(() => _selectedCat = c['slug'].toString()),
                    ),
                  )),
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? const Center(child: Text('No matching menu items'))
              : ListView.builder(
                  padding: const EdgeInsets.all(12),
                  itemCount: filtered.length,
                  itemBuilder: (ctx, idx) {
                    final item = filtered[idx] as Map<String, dynamic>;
                    final imgUrl = '$_baseUrl${item['imageUrl']}';
                    final available = item['isAvailable'] == true;
                    return Card(
                      color: Colors.white,
                      margin: const EdgeInsets.only(bottom: 10),
                      child: ListTile(
                        contentPadding: const EdgeInsets.all(10),
                        leading: ClipRRect(
                          borderRadius: BorderRadius.circular(8),
                          child: Container(
                            width: 68,
                            height: 68,
                            color: _cream,
                            child: Image.network(
                              imgUrl,
                              fit: BoxFit.contain,
                              errorBuilder: (_, __, ___) =>
                                  const Icon(Icons.fastfood, color: _maroon),
                            ),
                          ),
                        ),
                        title: Row(
                          children: [
                            Icon(
                              Icons.circle,
                              size: 11,
                              color: item['isVeg'] == true
                                  ? Colors.green
                                  : Colors.red,
                            ),
                            const SizedBox(width: 6),
                            Expanded(
                              child: Text(
                                item['name'].toString(),
                                style: const TextStyle(
                                    fontWeight: FontWeight.bold),
                              ),
                            ),
                          ],
                        ),
                        subtitle: Text(
                          '₹${item['price']} • ${item['categoryName']}${available ? '' : ' • Sold Out'}',
                        ),
                        trailing: FilledButton(
                          style: FilledButton.styleFrom(
                              backgroundColor: _swiggyOrange),
                          onPressed:
                              available ? () => _openItemSheet(item) : null,
                          child: const Text('ADD'),
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildCartTab() {
    if (_cart.isEmpty) {
      return const Center(child: Text('Your cart is empty'));
    }
    final subtotal = _cart.fold<double>(
        0, (sum, line) => sum + line.unitPrice * line.quantity);
    String mode = 'takeaway';
    String payment = 'upi';
    final tableCtrl = TextEditingController();
    final addrCtrl = TextEditingController(
        text: (_customer?['defaultAddress'] ?? '').toString());

    return StatefulBuilder(
      builder: (ctx, setTabState) => ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ..._cart.asMap().entries.map((entry) {
            final i = entry.key;
            final line = entry.value;
            return Card(
              child: ListTile(
                title: Text(line.itemName),
                subtitle: Text([
                  if (line.variantName.isNotEmpty) line.variantName,
                  ...line.addons,
                  '₹${line.unitPrice.toStringAsFixed(0)} × ${line.quantity}',
                ].join(' • ')),
                trailing: IconButton(
                  icon: const Icon(Icons.delete_outline),
                  onPressed: () => setState(() => _cart.removeAt(i)),
                ),
              ),
            );
          }),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            value: mode,
            decoration: const InputDecoration(labelText: 'Fulfillment Mode'),
            items: const [
              DropdownMenuItem(value: 'takeaway', child: Text('Takeaway')),
              DropdownMenuItem(value: 'dine-in', child: Text('Dine-In')),
              DropdownMenuItem(
                  value: 'drive-through', child: Text('Drive-Through')),
              DropdownMenuItem(value: 'delivery', child: Text('Home Delivery')),
            ],
            onChanged: (v) => setTabState(() => mode = v ?? 'takeaway'),
          ),
          if (mode == 'dine-in')
            TextField(
                controller: tableCtrl,
                decoration: const InputDecoration(labelText: 'Table Number')),
          if (mode == 'delivery')
            TextField(
                controller: addrCtrl,
                decoration:
                    const InputDecoration(labelText: 'Delivery Address')),
          const SizedBox(height: 10),
          DropdownButtonFormField<String>(
            value: payment,
            decoration: const InputDecoration(labelText: 'Payment Method'),
            items: const [
              DropdownMenuItem(value: 'upi', child: Text('UPI')),
              DropdownMenuItem(
                  value: 'cash', child: Text('Cash / Pay at Counter')),
              DropdownMenuItem(value: 'card', child: Text('Card')),
            ],
            onChanged: (v) => setTabState(() => payment = v ?? 'upi'),
          ),
          const SizedBox(height: 16),
          Text('Subtotal: ₹${subtotal.toStringAsFixed(0)}',
              style:
                  const TextStyle(fontSize: 18, fontWeight: FontWeight.bold)),
          const SizedBox(height: 12),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _swiggyOrange),
            onPressed: () async {
              if (_customer == null) {
                await _openAuthSheet();
                return;
              }
              try {
                final res = await _api('/api/orders', method: 'POST', body: {
                  'fulfillmentType': mode,
                  'paymentMethod': payment,
                  'tableNumber': tableCtrl.text.trim(),
                  'deliveryAddress': addrCtrl.text.trim(),
                  'items': _cart.map((e) => e.toApiJson()).toList(),
                });
                final order = res['order'] as Map<String, dynamic>;
                setState(() {
                  _cart.clear();
                  _orders.insert(0, order);
                  _knownStatuses[order['id'] as int] =
                      order['status'].toString();
                  _tabIndex = 2;
                });
                _toast('Order ${order['orderNumber']} placed!');
              } catch (e) {
                _toast(e.toString().replaceFirst('Exception: ', ''),
                    error: true);
              }
            },
            child: Text(_customer == null
                ? 'Sign In & Place Order'
                : 'Place Order'),
          ),
        ],
      ),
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
