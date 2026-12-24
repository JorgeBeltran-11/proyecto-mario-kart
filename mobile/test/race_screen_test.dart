import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:turbo_rally/data/lap_repository.dart';
import 'package:turbo_rally/data/local/app_database.dart';
import 'package:turbo_rally/data/remote/api_client.dart';
import 'package:turbo_rally/data/sync_service.dart';
import 'package:turbo_rally/main.dart';
import 'package:turbo_rally/ui/game_view.dart';

class FakeGame extends GameController {
  FakeGame() : super.fake();
  final calls = <String>[];
  @override
  Future<void> preview(String d, String t) async => calls.add('preview $d $t');
  @override
  Future<void> start(String d, String t, {int timeScale = 1}) async => calls.add('start $d $t x$timeScale');
  @override
  Future<void> registerLap() async => calls.add('register');
  @override
  Future<void> stop() async => calls.add('stop');
  @override
  Future<void> setPaused(bool p) async => calls.add('paused $p');
}

void main() {
  sqfliteFfiInit();
  databaseFactory = databaseFactoryFfiNoIsolate;

  testWidgets('elegir piloto, correr en modo demo y guardar la vuelta como pendiente', (tester) async {
    tester.view.physicalSize = const Size(1080, 2280);
    tester.view.devicePixelRatio = 2.6;
    addTearDown(tester.view.reset);
    final db = AppDatabase(overridePath: inMemoryDatabasePath);
    final game = FakeGame();
    Future<void> settle() async {
      await tester.runAsync(() => Future<void>.delayed(const Duration(milliseconds: 60)));
      await tester.pump(const Duration(milliseconds: 400));
    }

    await tester.pumpWidget(TurboRallyApp(
      repository: LapRepository(db),
      syncService: SyncService(db, ApiClient('http://x')),
      game: game,
      gameViewBuilder: (_) => const ColoredBox(color: Colors.blueGrey),
    ));
    game.handleMessage('{"type":"ready"}');
    await settle();

    await tester.tap(find.byKey(const ValueKey('driver-kilo')));
    await tester.tap(find.text('Modo demo'));
    await settle();
    await tester.tap(find.text('Iniciar carrera'));
    await settle();
    expect(game.calls.last, 'start kilo volcan_cuyabeno x10');
    expect(find.byType(NavigationBar), findsNothing, reason: 'carrera a pantalla completa');

    await tester.tap(find.text('Registrar vuelta'));
    expect(game.calls.last, 'register');
    game.handleMessage('{"type":"lap","lapMs":52345,"source":"manual"}');
    await settle();
    await tester.tap(find.text('Salir'));
    await settle();
    await tester.drag(find.byType(ListView).first, const Offset(0, -400));
    await settle();
    expect(find.text('0:52.345 · Kilo Nieve'), findsOneWidget);
    expect(find.text('pendiente'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });
}
