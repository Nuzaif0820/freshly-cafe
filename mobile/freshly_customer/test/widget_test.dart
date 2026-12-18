import 'package:flutter_test/flutter_test.dart';
import 'package:freshly_customer/main.dart';

void main() {
  testWidgets('FreshlyCustomerApp renders title', (WidgetTester tester) async {
    await tester.pumpWidget(const FreshlyCustomerApp());
    expect(find.text('Freshly Cafe'), findsOneWidget);
  });
}
