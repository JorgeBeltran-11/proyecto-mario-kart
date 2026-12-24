import 'package:flutter/material.dart';

import 'config.dart';
import 'data/lap_repository.dart';
import 'data/local/app_database.dart';
import 'data/remote/api_client.dart';
import 'data/sync_service.dart';
import 'platform/platform.dart';
import 'ui/game_view.dart';
import 'ui/leaderboard_screen.dart';
import 'ui/privacy_dialog.dart';
import 'ui/race_screen.dart';

/// Composición de dependencias de la app (equivalente a main.rs del backend):
/// UI → LapRepository / SyncService → AppDatabase (SQLite) + ApiClient (HTTP).
Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  setUpDatabase();
  final db = AppDatabase();
  final api = ApiClient(apiBaseUrl);
  final sync = SyncService(db, api);
  await sync.loadServerUrl();
  runApp(TurboRallyApp(
    repository: LapRepository(db),
    syncService: sync,
    game: GameController(),
  ));
}

class TurboRallyApp extends StatelessWidget {
  final LapRepository repository;
  final SyncService syncService;
  final GameController game;
  final Widget Function(GameController)? gameViewBuilder;

  const TurboRallyApp({
    super.key,
    required this.repository,
    required this.syncService,
    required this.game,
    this.gameViewBuilder,
  });

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'Turbo Rally',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorSchemeSeed: const Color(0xFFD81B2B),
        brightness: Brightness.dark,
        useMaterial3: true,
      ),
      home: HomePage(
        repository: repository,
        syncService: syncService,
        game: game,
        gameViewBuilder: gameViewBuilder,
      ),
    );
  }
}

class HomePage extends StatefulWidget {
  final LapRepository repository;
  final SyncService syncService;
  final GameController game;
  final Widget Function(GameController)? gameViewBuilder;

  const HomePage({
    super.key,
    required this.repository,
    required this.syncService,
    required this.game,
    this.gameViewBuilder,
  });

  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  int _tab = 0;
  int _pending = 0;
  bool _racing = false;

  /// Sube cada vez que cambia SQLite; las pantallas la escuchan y releen de allí.
  /// (No se recrean las pantallas: recrear la de carrera recargaría el motor 3D.)
  final ValueNotifier<int> _dataRevision = ValueNotifier(0);

  @override
  void initState() {
    super.initState();
    _dataRevision.addListener(_refreshPending);
    _refreshPending();
  }

  @override
  void dispose() {
    _dataRevision.dispose();
    super.dispose();
  }

  Future<void> _refreshPending() async {
    final count = await widget.repository.pendingCount();
    if (mounted) setState(() => _pending = count);
  }

  Future<void> _editServer() async {
    final field = TextEditingController(text: widget.syncService.serverUrl);
    final url = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Servidor'),
        content: TextField(
          controller: field,
          keyboardType: TextInputType.url,
          autocorrect: false,
          decoration: const InputDecoration(
            labelText: 'Dirección del backend',
            helperText: 'Emulador: http://10.0.2.2:8080\nTeléfono: http://IP-de-tu-PC:8080',
            helperMaxLines: 2,
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancelar')),
          FilledButton(
            onPressed: () {
              final uri = Uri.tryParse(field.text.trim());
              if (uri != null && uri.scheme.startsWith('http') && uri.host.isNotEmpty) {
                Navigator.pop(context, field.text);
              }
            },
            child: const Text('Guardar'),
          ),
        ],
      ),
    );
    if (url == null) return;
    await widget.syncService.setServerUrl(url);
    _dataRevision.value++;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      // En carrera el juego ocupa toda la pantalla.
      appBar: _racing
          ? null
          : AppBar(
              title: const Text('Turbo Rally'),
              actions: [
                IconButton(
                  tooltip: 'Privacidad',
                  icon: const Icon(Icons.privacy_tip_outlined),
                  onPressed: () => showPrivacyPolicy(context),
                ),
                IconButton(
                  tooltip: 'Servidor',
                  icon: const Icon(Icons.dns_outlined),
                  onPressed: _editServer,
                ),
                Padding(
                  padding: const EdgeInsets.only(right: 16, left: 8),
                  child: Badge(
                    isLabelVisible: _pending > 0,
                    label: Text('$_pending'),
                    child: const Icon(Icons.cloud_upload_outlined),
                  ),
                ),
              ],
            ),
      body: IndexedStack(
        index: _tab,
        children: [
          RaceScreen(
            repository: widget.repository,
            game: widget.game,
            active: _tab == 0,
            dataRevision: _dataRevision,
            onRacingChanged: (v) => setState(() => _racing = v),
            gameViewBuilder: widget.gameViewBuilder ?? (c) => GameView(controller: c),
          ),
          LeaderboardScreen(
            repository: widget.repository,
            syncService: widget.syncService,
            dataRevision: _dataRevision,
          ),
        ],
      ),
      bottomNavigationBar: _racing
          ? null
          : NavigationBar(
              selectedIndex: _tab,
              onDestinationSelected: (i) => setState(() => _tab = i),
              destinations: const [
                NavigationDestination(icon: Icon(Icons.sports_score), label: 'Carrera'),
                NavigationDestination(icon: Icon(Icons.leaderboard), label: 'Clasificación'),
              ],
            ),
    );
  }
}
