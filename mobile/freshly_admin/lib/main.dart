import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:http/http.dart' as http;
import 'package:shared_preferences/shared_preferences.dart';

void main() {
  runApp(const FreshlyAdminApp());
}

const _swiggyOrange = Color(0xFFD11D12);
const _maroon = Color(0xFF9E160E);
const _gold = Color(0xFFFAF3E4);
const _cream = Color(0xFFFAF6EE);
const _espresso = Color(0xFF7A100A);
const String _localAppVersion = '2.1.0';
const int _localBuildCode = 2;

String defaultAdminServerUrl() {
  const envUrl = String.fromEnvironment('API_BASE_URL');
  if (envUrl.isNotEmpty) return envUrl;
  if (!kIsWeb && defaultTargetPlatform == TargetPlatform.android) {
    return 'http://10.139.70.254:3001';
  }
  return 'http://127.0.0.1:3001';
}

List<String> candidateAdminUrls(String current) {
  const envUrl = String.fromEnvironment('API_BASE_URL');
  return <String>{
    if (current.isNotEmpty) current,
    if (envUrl.isNotEmpty) envUrl,
    'http://10.139.70.254:3001',
    'http://10.0.2.2:3001',
    'http://127.0.0.1:3001',
  }.toList();
}

class FreshlyAdminApp extends StatelessWidget {
  const FreshlyAdminApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Freshly Cafe Partner',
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
      home: const AdminShell(),
    );
  }
}

class AdminShell extends StatefulWidget {
  const AdminShell({super.key});

  @override
  State<AdminShell> createState() => _AdminShellState();
}

class _AdminShellState extends State<AdminShell> {
  int _tabIndex = 0;
  String _orderTab = 'active';
  String _baseUrl = defaultAdminServerUrl();
  String _token = '';
  Map<String, dynamic>? _admin;
  Map<String, dynamic> _settings = {};
  Map<String, dynamic>? _appUpdate;
  List<dynamic> _orders = [];
  List<dynamic> _menu = [];
  Map<String, dynamic> _analytics = {};
  bool _loading = true;
  bool _buzzerEnabled = true;
  int _lastSeenOrderId = 0;
  String? _error;
  Timer? _pollTimer;

  final _emailCtrl = TextEditingController();
  final _passCtrl = TextEditingController();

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
    final savedUrl = prefs.getString('fc_admin_url');
    final savedToken = prefs.getString('fc_admin_token') ?? '';
    if (savedUrl != null && savedUrl.isNotEmpty) _baseUrl = savedUrl;
    _token = savedToken;
    await _loadAdminState();
    _pollTimer = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_admin != null && !_loading) {
        _pollAdminOrders();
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
    } else if (method == 'PATCH') {
      res = await http
          .patch(uri, headers: _headers(), body: jsonEncode(body ?? {}))
          .timeout(const Duration(seconds: 6));
    } else if (method == 'DELETE') {
      res = await http
          .delete(uri, headers: _headers())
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

  void _ringBuzzer() {
    if (!_buzzerEnabled) return;
    HapticFeedback.heavyImpact();
    SystemSound.play(SystemSoundType.alert);
  }

  Future<void> _pollAdminOrders() async {
    try {
      final res = await _api('/api/admin/orders');
      final fresh = List<dynamic>.from(res['orders'] ?? []);
      int maxId = _lastSeenOrderId;
      bool hasNewOrder = false;
      for (final raw in fresh) {
        final o = raw as Map<String, dynamic>;
        final id = o['id'] as int;
        if (id > _lastSeenOrderId) {
          if (_lastSeenOrderId > 0 || o['status'] == 'pending') {
            hasNewOrder = true;
          }
          if (id > maxId) maxId = id;
        }
      }
      _lastSeenOrderId = maxId;

      final hasPending = fresh.any((o) => o['status'] == 'pending');
      if (hasNewOrder || hasPending) {
        _ringBuzzer();
      }
      if (hasNewOrder) {
        _toast('🔔 New customer order received!');
      }
      if (mounted) {
        final analyticsRes = await _api('/api/admin/analytics');
        setState(() {
          _orders = fresh;
          _analytics = analyticsRes;
        });
      }
    } catch (_) {}
  }

  Future<void> _loadAdminState() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      Map<String, dynamic>? boot;
      Object? lastErr;
      for (final candidate in candidateAdminUrls(_baseUrl)) {
        try {
          boot = await _api('/api/admin/bootstrap', overrideBase: candidate);
          if (_baseUrl != candidate) {
            _baseUrl = candidate;
            final prefs = await SharedPreferences.getInstance();
            await prefs.setString('fc_admin_url', candidate);
          }
          break;
        } catch (e) {
          lastErr = e;
        }
      }
      if (boot == null) {
        throw lastErr ?? Exception('Unable to reach Freshly Cafe Admin server');
      }
      _settings = Map<String, dynamic>.from(boot['settings'] ?? {});
      _appUpdate = boot['appUpdate'] != null
          ? Map<String, dynamic>.from(boot['appUpdate'] as Map)
          : null;
      _admin = boot['admin'] as Map<String, dynamic>?;
      if (_admin != null) {
        final results = await Future.wait([
          _api('/api/admin/orders'),
          _api('/api/menu'),
          _api('/api/admin/analytics'),
        ]);
        _orders = List<dynamic>.from(results[0]['orders'] ?? []);
        _menu = List<dynamic>.from(results[1]['items'] ?? []);
        _analytics = results[2];
        for (final raw in _orders) {
          final id = (raw as Map<String, dynamic>)['id'] as int;
          if (id > _lastSeenOrderId) _lastSeenOrderId = id;
        }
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
    return remoteBuild > _localBuildCode ||
        (remoteVer.isNotEmpty && remoteVer != _localAppVersion);
  }

  Future<void> _openAppUpdateDialog() async {
    final upd = _appUpdate;
    final remoteVer = (upd?['version'] ?? _localAppVersion).toString();
    await showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(upd?['title']?.toString() ?? 'Freshly Cafe Partner'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Installed Partner App: v$_localAppVersion (Build $_localBuildCode)'),
            Text('Latest Published: v$remoteVer (Build ${upd?['androidVersionCode'] ?? _localBuildCode})'),
            const SizedBox(height: 10),
            Text(
              upd?['notes']?.toString() ?? 'Up to date.',
              style: const TextStyle(color: Colors.black87, fontSize: 13.5),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Close')),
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
        title: const Text('Admin Server URL'),
        content: TextField(
          controller: ctrl,
          decoration: const InputDecoration(
            labelText: 'Admin API URL',
            hintText: 'http://10.139.70.254:3001',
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
                await prefs.setString('fc_admin_url', next);
                _baseUrl = next;
              }
              if (ctx.mounted) Navigator.pop(ctx);
              await _loadAdminState();
            },
            child: const Text('Save & Connect'),
          ),
        ],
      ),
    );
  }

  Widget _buildLoginGate() {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 400),
        child: Card(
          margin: const EdgeInsets.all(20),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Icon(Icons.lock_outline, size: 42, color: _maroon),
                const SizedBox(height: 8),
                const Text('Freshly Cafe Partner Login',
                    textAlign: TextAlign.center,
                    style:
                        TextStyle(fontSize: 20, fontWeight: FontWeight.bold)),
                const SizedBox(height: 14),
                TextField(
                  controller: _emailCtrl,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: 'Admin Email'),
                ),
                TextField(
                  controller: _passCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'Password'),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: _swiggyOrange),
                  onPressed: () async {
                    try {
                      final res = await _api('/api/auth/admin/login',
                          method: 'POST',
                          body: {
                            'email': _emailCtrl.text.trim(),
                            'password': _passCtrl.text,
                          });
                      final prefs = await SharedPreferences.getInstance();
                      _token = (res['token'] ?? '').toString();
                      await prefs.setString('fc_admin_token', _token);
                      _admin = res['user'] as Map<String, dynamic>?;
                      await _loadAdminState();
                      _toast('Signed in as ${_admin?['name'] ?? 'Admin'}');
                    } catch (e) {
                      _toast(e.toString().replaceFirst('Exception: ', ''),
                          error: true);
                    }
                  },
                  child: const Text('Sign In'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  String? _nextStatus(Map<String, dynamic> order) {
    switch (order['status']) {
      case 'pending':
        return 'confirmed';
      case 'confirmed':
        return 'preparing';
      case 'preparing':
        return order['fulfillmentType'] == 'delivery'
            ? 'out-for-delivery'
            : 'ready';
      case 'ready':
      case 'out-for-delivery':
        return 'completed';
      default:
        return null;
    }
  }

  String _nextLabel(String next) {
    switch (next) {
      case 'confirmed':
        return '✔ Accept Order';
      case 'preparing':
        return '🔥 Start Preparing';
      case 'ready':
        return '✅ Mark Food Ready';
      case 'out-for-delivery':
        return '🛵 Dispatch Rider';
      case 'completed':
        return '🎉 Complete';
      default:
        return next.toUpperCase();
    }
  }

  Future<void> _confirmDeleteOrder(Map<String, dynamic> o) async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete ${o['orderNumber']}?'),
        content: const Text(
            'This will permanently remove the order from both Admin and Customer history.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _maroon),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await _api('/api/admin/orders/${o['id']}', method: 'DELETE');
      _toast('Deleted ${o['orderNumber']}');
      await _loadAdminState();
    }
  }

  Future<void> _confirmClearAllOrders() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Clear All Order History?'),
        content: const Text(
            'This will permanently delete all orders for both Admin and Customers.'),
        actions: [
          TextButton(
              onPressed: () => Navigator.pop(ctx, false),
              child: const Text('Cancel')),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: _maroon),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Clear All'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await _api('/api/admin/orders?scope=all', method: 'DELETE');
      _toast('Order history cleared');
      await _loadAdminState();
    }
  }

  Widget _buildOrdersTab() {
    final pendingList =
        _orders.where((o) => o['status'] == 'pending').toList();
    final filtered = _orders.where((o) {
      final st = o['status'].toString();
      if (_orderTab == 'active') {
        return !['completed', 'cancelled'].contains(st);
      }
      if (_orderTab == 'pending') return st == 'pending';
      if (_orderTab == 'preparing') {
        return ['confirmed', 'preparing'].contains(st);
      }
      if (_orderTab == 'ready') {
        return ['ready', 'out-for-delivery'].contains(st);
      }
      if (_orderTab == 'past') {
        return ['completed', 'cancelled'].contains(st);
      }
      return true;
    }).toList();

    return Column(
      children: [
        if (pendingList.isNotEmpty)
          Container(
            width: double.infinity,
            margin: const EdgeInsets.fromLTRB(12, 10, 12, 4),
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: _swiggyOrange,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                const Icon(Icons.notifications_active, color: Colors.white),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    '${pendingList.length} NEW ORDER(S) RINGING!',
                    style: const TextStyle(
                        color: Colors.white, fontWeight: FontWeight.bold),
                  ),
                ),
                FilledButton(
                  style: FilledButton.styleFrom(backgroundColor: _espresso),
                  onPressed: () async {
                    for (final o in pendingList) {
                      await _api('/api/admin/orders/${o['id']}/status',
                          method: 'PATCH', body: {'status': 'confirmed'});
                    }
                    await _loadAdminState();
                  },
                  child: const Text('Accept All'),
                ),
              ],
            ),
          ),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 8, 12, 4),
          child: Row(
            children: [
              Expanded(
                child: SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      ['active', 'Active'],
                      ['pending', 'New (${pendingList.length})'],
                      ['preparing', 'Preparing'],
                      ['ready', 'Ready'],
                      ['past', 'Past'],
                      ['all', 'All'],
                    ]
                        .map(
                          (pair) => Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: ChoiceChip(
                              label: Text(pair[1]),
                              selected: _orderTab == pair[0],
                              onSelected: (_) =>
                                  setState(() => _orderTab = pair[0]),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                ),
              ),
              if (_orders.isNotEmpty)
                IconButton(
                  icon: const Icon(Icons.delete_sweep, color: _maroon),
                  tooltip: 'Clear All Order History',
                  onPressed: _confirmClearAllOrders,
                ),
            ],
          ),
        ),
        Expanded(
          child: filtered.isEmpty
              ? RefreshIndicator(
                  onRefresh: _loadAdminState,
                  child: ListView(
                    children: const [
                      SizedBox(height: 120),
                      Center(child: Text('No orders in this queue')),
                    ],
                  ),
                )
              : RefreshIndicator(
                  onRefresh: _loadAdminState,
                  child: ListView.builder(
                    padding: const EdgeInsets.all(12),
                    itemCount: filtered.length,
                    itemBuilder: (ctx, i) {
                      final o = filtered[i] as Map<String, dynamic>;
                      final next = _nextStatus(o);
                      final isPending = o['status'] == 'pending';
                      return Card(
                        shape: RoundedRectangleBorder(
                          borderRadius: BorderRadius.circular(12),
                          side: isPending
                              ? const BorderSide(
                                  color: _swiggyOrange, width: 2)
                              : BorderSide.none,
                        ),
                        margin: const EdgeInsets.only(bottom: 10),
                        child: Padding(
                          padding: const EdgeInsets.all(12),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Text(
                                    '${o['orderNumber']} • ${o['fulfillmentType'].toString().toUpperCase()}',
                                    style: const TextStyle(
                                        fontWeight: FontWeight.bold),
                                  ),
                                  Row(
                                    children: [
                                      Chip(
                                          label: Text(o['status']
                                              .toString()
                                              .toUpperCase())),
                                      IconButton(
                                        icon: const Icon(Icons.delete_outline,
                                            color: _maroon),
                                        onPressed: () =>
                                            _confirmDeleteOrder(o),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                              Text(
                                  '${o['customerName']} (${o['customerPhone']}) • ₹${o['total']}'),
                              if (next != null) ...[
                                const SizedBox(height: 8),
                                FilledButton(
                                  style: FilledButton.styleFrom(
                                    backgroundColor: next == 'confirmed'
                                        ? _swiggyOrange
                                        : _maroon,
                                  ),
                                  onPressed: () async {
                                    await _api(
                                        '/api/admin/orders/${o['id']}/status',
                                        method: 'PATCH',
                                        body: {'status': next});
                                    await _loadAdminState();
                                  },
                                  child: Text(_nextLabel(next)),
                                ),
                              ],
                            ],
                          ),
                        ),
                      );
                    },
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildStockTab() {
    return ListView.builder(
      padding: const EdgeInsets.all(12),
      itemCount: _menu.length,
      itemBuilder: (ctx, i) {
        final m = _menu[i] as Map<String, dynamic>;
        final available = m['isAvailable'] == true;
        return Card(
          child: SwitchListTile(
            title: Text(m['name'].toString()),
            subtitle: Text('${m['categoryName']} • ₹${m['price']}'),
            value: available,
            onChanged: (val) async {
              await _api('/api/admin/menu/${m['id']}',
                  method: 'PATCH', body: {'isAvailable': val});
              await _loadAdminState();
            },
          ),
        );
      },
    );
  }

  Widget _buildStoreTab() {
    final summary = Map<String, dynamic>.from(_analytics['summary'] ?? {});
    final accepting = _settings['acceptingOrders'] == 'true';
    final deliveryOn = _settings['deliveryEnabled'] == 'true';
    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: ListTile(
            title: const Text('Total Orders'),
            trailing: Text('${summary['totalOrders'] ?? 0}',
                style: const TextStyle(
                    fontSize: 18, fontWeight: FontWeight.bold)),
          ),
        ),
        Card(
          child: ListTile(
            title: const Text('Total Revenue'),
            trailing: Text('₹${summary['totalRevenue'] ?? 0}',
                style: const TextStyle(
                    fontSize: 18, fontWeight: FontWeight.bold)),
          ),
        ),
        SwitchListTile(
          title: const Text('Accepting Online Orders'),
          value: accepting,
          onChanged: (v) async {
            await _api('/api/admin/settings',
                method: 'PATCH', body: {'acceptingOrders': v});
            await _loadAdminState();
          },
        ),
        SwitchListTile(
          title: const Text('Home Delivery Enabled'),
          value: deliveryOn,
          onChanged: (v) async {
            await _api('/api/admin/settings',
                method: 'PATCH', body: {'deliveryEnabled': v});
            await _loadAdminState();
          },
        ),
        if (_appUpdate != null)
          Card(
            child: ListTile(
              leading: const Icon(Icons.auto_awesome, color: _swiggyOrange),
              title: Text(
                  'Published App Version: v${_appUpdate!['version']} (Build ${_appUpdate!['androidVersionCode']})'),
              subtitle: Text((_appUpdate!['notes'] ?? '').toString()),
              trailing: TextButton(
                onPressed: _openAppUpdateDialog,
                child: const Text('Details'),
              ),
            ),
          ),
      ],
    );
  }

  @override
  Widget build(BuildContext context) {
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
            const Expanded(
              child: Text('Freshly Partner', overflow: TextOverflow.ellipsis),
            ),
          ],
        ),
        actions: [
          IconButton(
            icon: Badge(
              isLabelVisible: _hasNewAppUpdate,
              child: const Icon(Icons.system_update_alt),
            ),
            tooltip: 'App Version',
            onPressed: _openAppUpdateDialog,
          ),
          if (_admin != null)
            IconButton(
              icon: Icon(
                  _buzzerEnabled ? Icons.notifications_active : Icons.notifications_off),
              tooltip: _buzzerEnabled ? 'Buzzer ON' : 'Buzzer Muted',
              onPressed: () {
                setState(() => _buzzerEnabled = !_buzzerEnabled);
                if (_buzzerEnabled) _ringBuzzer();
                _toast(_buzzerEnabled
                    ? 'Kitchen buzzer enabled'
                    : 'Kitchen buzzer muted');
              },
            ),
          IconButton(
              icon: const Icon(Icons.dns_outlined),
              onPressed: _openServerSettings),
          if (_admin != null)
            IconButton(
              icon: const Icon(Icons.logout),
              onPressed: () async {
                await _api('/api/auth/admin/logout', method: 'POST');
                final prefs = await SharedPreferences.getInstance();
                await prefs.remove('fc_admin_token');
                setState(() {
                  _token = '';
                  _admin = null;
                });
              },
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
                          'Cannot reach Admin server',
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
                                onPressed: _loadAdminState,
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
              : _admin == null
                  ? _buildLoginGate()
                  : IndexedStack(
                      index: _tabIndex,
                      children: [
                        _buildOrdersTab(),
                        _buildStockTab(),
                        _buildStoreTab(),
                      ],
                    ),
      bottomNavigationBar: _admin == null
          ? null
          : NavigationBar(
              selectedIndex: _tabIndex,
              onDestinationSelected: (i) => setState(() => _tabIndex = i),
              destinations: const [
                NavigationDestination(
                    icon: Icon(Icons.receipt_long), label: 'Orders'),
                NavigationDestination(
                    icon: Icon(Icons.inventory_2_outlined), label: 'Stock'),
                NavigationDestination(
                    icon: Icon(Icons.tune), label: 'Store'),
              ],
            ),
    );
  }
}
