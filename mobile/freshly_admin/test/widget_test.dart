import 'package:flutter_test/flutter_test.dart';
import 'package:freshly_admin/main.dart';

void main() {
  testWidgets('FreshlyAdminApp renders title', (WidgetTester tester) async {
    await tester.pumpWidget(const FreshlyAdminApp());
    expect(find.text('Freshly Partner'), findsOneWidget);
  });
}
