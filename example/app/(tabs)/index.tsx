import { useEffect, useState } from "react";
import {
  StyleSheet,
  Alert,
  AppState,
  TouchableOpacity,
  ScrollView,
  Platform,
  ActivityIndicator,
} from "react-native";

import { Text, View } from "@/components/Themed";
import {
  ApplePayButton,
  formatAmount,
  GooglePayButton,
  HybridPaymentHandler,
  usePaymentCheckout,
} from "@gmisoftware/react-native-pay";

// Rehearses the release checklist:
// https://github.com/gmi-software/react-native-pay/blob/main/docs/guides/testing.md#release-checklist
const SIMULATED_SERVER_MODES = ["off", "approve", "decline", "slow"] as const;
type SimulatedServerMode = (typeof SIMULATED_SERVER_MODES)[number];

export default function TabOneScreen() {
  const paymentServiceName = Platform.OS === "ios" ? "Apple Pay" : "Google Pay";
  const [simulatedServer, setSimulatedServer] =
    useState<SimulatedServerMode>("off");
  // The mode the last payment ran with. In "off" mode nothing charged the
  // token, so the screen must not call the payment successful.
  const [paidWithServer, setPaidWithServer] = useState(false);

  // Initialize checkout hook
  const {
    isSupported,
    hasActiveCard,
    isCheckingStatus,
    refreshStatus,
    items,
    total,
    addItem,
    addItems,
    clearItems,
    startPayment,
    isProcessing,
    result,
    error,
    reset,
    paymentRequest,
  } = usePaymentCheckout({
    merchantName: "React Native Pay Demo",
    countryCode: "US",
    currencyCode: "USD",
    // Stands in for your backend charging the token while the sheet waits.
    onAuthorize:
      simulatedServer === "off"
        ? undefined
        : async () => {
            // "slow" answers after the library's 25-second limit.
            const delay = simulatedServer === "slow" ? 30_000 : 1500;
            await new Promise((resolve) => setTimeout(resolve, delay));
            return simulatedServer !== "decline"
              ? { status: "success" }
              : { status: "failure", error: "Declined by the test server" };
          },
  });

  // A card added in Wallet after "Set up Apple Pay" shows up on return.
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshStatus();
    });
    return () => subscription.remove();
  }, [refreshStatus]);

  const handleCycleSimulatedServer = () => {
    const next =
      (SIMULATED_SERVER_MODES.indexOf(simulatedServer) + 1) %
      SIMULATED_SERVER_MODES.length;
    setSimulatedServer(SIMULATED_SERVER_MODES[next]);
  };

  // Show status info
  const handleCheckStatus = () => {
    if (hasActiveCard) {
      Alert.alert(
        `${paymentServiceName} Available`,
        `${paymentServiceName} is ready to use!`,
      );
    } else if (isSupported) {
      Alert.alert(
        "No Card Yet",
        Platform.OS === "ios"
          ? "Tap Set up Apple Pay to add a card in Wallet"
          : "You can add a card in the Google Pay sheet",
      );
    } else {
      Alert.alert(
        "Not Available",
        `${paymentServiceName} is not available on this device`,
      );
    }
  };

  // Add coffee order
  const handleAddCoffee = () => {
    clearItems(); // Clear previous items
    addItems([
      { label: "Coffee", amount: 4.99 },
      { label: "Tax", amount: 0.5 },
    ]);
  };

  // Add coffee beans with delivery
  const handleAddDelivery = () => {
    clearItems(); // Clear previous items
    addItems([
      { label: "Coffee Beans", amount: 14.99 },
      { label: "Delivery", amount: 4.99 },
    ]);
  };

  // Add custom items
  const handleAddCustom = () => {
    addItem("Custom Item", 19.99);
  };

  // Process payment
  const handlePayment = async () => {
    const withServer = simulatedServer !== "off";
    setPaidWithServer(withServer);
    const paymentResult = await startPayment();

    if (paymentResult.status === "success") {
      const card = paymentResult.token?.paymentMethod.displayName ?? "your card";
      Alert.alert(
        withServer ? "Payment Successful!" : "Authorized (no server)",
        withServer
          ? `Charged ${card} on the simulated server`
          : `Got a token for ${card}. Nothing charged it: send it to your server.`,
        [
          {
            text: "OK",
            onPress: () => {
              reset();
              clearItems();
            },
          },
        ],
      );
    } else if (
      paymentResult.status === "failed" &&
      paymentResult.code !== "IN_PROGRESS"
    ) {
      Alert.alert(
        "Payment Failed",
        `${paymentResult.error} (${paymentResult.code})`,
        [{ text: "OK" }],
      );
    }
    // "cancelled": the user closed the sheet, so there is nothing to report.
  };

  return (
    <ScrollView style={styles.container}>
      <Text style={styles.title}>{paymentServiceName} Demo</Text>

      {/* Status Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>{paymentServiceName} Status</Text>
        <TouchableOpacity style={styles.button} onPress={handleCheckStatus}>
          <Text style={styles.buttonText}>Check Status</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.button} onPress={refreshStatus}>
          <Text style={styles.buttonText}>Refresh Status</Text>
        </TouchableOpacity>

        <View style={styles.statusContainer}>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Supported:</Text>
            <Text
              style={[
                styles.statusValue,
                isSupported ? styles.statusYes : styles.statusNo,
              ]}
            >
              {isSupported ? "✓ Yes" : "✗ No"}
            </Text>
          </View>
          <View style={styles.statusRow}>
            <Text style={styles.statusLabel}>Card Ready:</Text>
            <Text
              style={[
                styles.statusValue,
                hasActiveCard ? styles.statusYes : styles.statusNo,
              ]}
            >
              {hasActiveCard ? "✓ Yes" : "✗ No"}
            </Text>
          </View>
        </View>
        {/* In place, so a refresh never hides the rest of the screen. */}
        {isCheckingStatus && (
          <Text style={styles.loadingText}>
            Checking {paymentServiceName} availability...
          </Text>
        )}
      </View>

      {/* Simulated Server Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Simulated Server (onAuthorize)</Text>
        <TouchableOpacity
          style={styles.button}
          onPress={handleCycleSimulatedServer}
        >
          <Text style={styles.buttonText}>Mode: {simulatedServer}</Text>
        </TouchableOpacity>
      </View>

      {/* Quick Add Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Add</Text>
        <TouchableOpacity
          style={[styles.quickButton, styles.coffeeButton]}
          onPress={handleAddCoffee}
        >
          <Text style={styles.quickButtonText}>☕️ Add Coffee Order</Text>
          <Text style={styles.quickButtonPrice}>$5.49</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickButton, styles.deliveryButton]}
          onPress={handleAddDelivery}
        >
          <Text style={styles.quickButtonText}>🚚 Add Beans + Delivery</Text>
          <Text style={styles.quickButtonPrice}>$19.98</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.quickButton, styles.customButton]}
          onPress={handleAddCustom}
        >
          <Text style={styles.quickButtonText}>➕ Add Custom Item</Text>
          <Text style={styles.quickButtonPrice}>$19.99</Text>
        </TouchableOpacity>
      </View>

      {/* Cart Section */}
      <View style={styles.section}>
        <View style={styles.cartHeader}>
          <Text style={styles.sectionTitle}>Cart ({items.length})</Text>
          {items.length > 0 && (
            <TouchableOpacity onPress={clearItems}>
              <Text style={styles.clearText}>Clear</Text>
            </TouchableOpacity>
          )}
        </View>

        {items.length === 0 ? (
          <Text style={styles.emptyText}>
            Use Quick Add buttons to add items
          </Text>
        ) : (
          <>
            {items.map((item, index) => (
              <View key={index} style={styles.cartItem}>
                <Text style={styles.itemLabel}>{item.label}</Text>
                <Text style={styles.itemAmount}>${formatAmount(item.amount)}</Text>
              </View>
            ))}

            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total:</Text>
              <Text style={styles.totalAmount}>${total.toFixed(2)}</Text>
            </View>
          </>
        )}
      </View>

      {/* Payment Result */}
      {error && (
        <View style={styles.errorBox}>
          <Text style={styles.errorTitle}>❌ Payment Failed</Text>
          <Text style={styles.errorMessage}>{error.message}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={reset}>
            <Text style={styles.retryText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {result?.status === "success" && (
        <View style={styles.successBox}>
          <Text style={styles.successTitle}>
            {paidWithServer ? "✅ Payment Successful!" : "Authorized (no server)"}
          </Text>
          <Text style={styles.successMessage}>
            {paidWithServer ? "Charged " : "Token for "}
            {result.token?.paymentMethod.displayName ?? "your card"}
          </Text>
        </View>
      )}

      {/* Payment Button */}
      {items.length > 0 && result?.status !== "success" && isSupported && (
        <View style={styles.section}>
          <Text style={styles.paymentTitle}>Complete Payment</Text>
          {isProcessing ? (
            <View style={styles.processingContainer}>
              <ActivityIndicator size="large" color="#007AFF" />
              <Text style={styles.processingText}>Processing payment...</Text>
            </View>
          ) : (
            <>
              {Platform.OS === "ios" ? (
                hasActiveCard ? (
                  <ApplePayButton
                    buttonType="buy"
                    buttonStyle="black"
                    onPress={handlePayment}
                    style={styles.payButton}
                  />
                ) : (
                  <ApplePayButton
                    buttonType="setUp"
                    buttonStyle="black"
                    onPress={() => HybridPaymentHandler.openPaymentSetup()}
                    style={styles.payButton}
                  />
                )
              ) : (
                <GooglePayButton
                  buttonType="buy"
                  theme="dark"
                  radius={8}
                  // The cards the request accepts, so the button shows one of them.
                  supportedNetworks={paymentRequest.supportedNetworks}
                  googlePayAllowedAuthMethods={paymentRequest.googlePayAllowedAuthMethods}
                  googlePayAllowPrepaidCards={paymentRequest.googlePayAllowPrepaidCards}
                  merchantCapabilities={paymentRequest.merchantCapabilities}
                  onPress={handlePayment}
                  style={styles.payButton}
                />
              )}
            </>
          )}
        </View>
      )}

      {!isSupported && !isCheckingStatus && (
        <View style={styles.unavailableBox}>
          <Text style={styles.unavailableText}>
            {paymentServiceName} is not available on this device
          </Text>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f5f5f5",
    padding: 16,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: "#666",
    textAlign: "center",
  },
  title: {
    fontSize: 28,
    fontWeight: "bold",
    textAlign: "center",
    marginBottom: 24,
    marginTop: 16,
    color: "#333",
  },
  section: {
    backgroundColor: "white",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 12,
    color: "#333",
  },
  button: {
    backgroundColor: "#007AFF",
    padding: 14,
    borderRadius: 8,
    marginBottom: 12,
  },
  buttonText: {
    color: "white",
    textAlign: "center",
    fontWeight: "600",
    fontSize: 16,
  },
  statusContainer: {
    backgroundColor: "#f8f9fa",
    padding: 12,
    borderRadius: 8,
  },
  statusRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
  },
  statusLabel: {
    fontSize: 14,
    color: "#666",
  },
  statusValue: {
    fontSize: 14,
    fontWeight: "600",
  },
  statusYes: {
    color: "#34C759",
  },
  statusNo: {
    color: "#FF3B30",
  },
  quickButton: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderRadius: 8,
    marginBottom: 10,
  },
  coffeeButton: {
    backgroundColor: "#8B4513",
  },
  deliveryButton: {
    backgroundColor: "#007AFF",
  },
  customButton: {
    backgroundColor: "#34C759",
  },
  quickButtonText: {
    color: "white",
    fontSize: 16,
    fontWeight: "600",
  },
  quickButtonPrice: {
    color: "white",
    fontSize: 16,
    fontWeight: "bold",
  },
  cartHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  clearText: {
    color: "#FF3B30",
    fontSize: 14,
    fontWeight: "600",
  },
  emptyText: {
    textAlign: "center",
    color: "#999",
    paddingVertical: 20,
    fontSize: 14,
  },
  cartItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  itemLabel: {
    fontSize: 16,
    color: "#333",
  },
  itemAmount: {
    fontSize: 16,
    fontWeight: "600",
    color: "#333",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 12,
    marginTop: 8,
    borderTopWidth: 2,
    borderTopColor: "#333",
  },
  totalLabel: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#333",
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#007AFF",
  },
  errorBox: {
    backgroundColor: "#FFEBEE",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#FF3B30",
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#D32F2F",
    marginBottom: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: "#B71C1C",
    marginBottom: 12,
  },
  retryButton: {
    backgroundColor: "#FF3B30",
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    alignSelf: "flex-start",
  },
  retryText: {
    color: "white",
    fontWeight: "600",
  },
  successBox: {
    backgroundColor: "#E8F5E9",
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#34C759",
  },
  successTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#2E7D32",
    marginBottom: 8,
  },
  successMessage: {
    fontSize: 14,
    color: "#1B5E20",
  },
  paymentTitle: {
    fontSize: 16,
    fontWeight: "600",
    marginBottom: 12,
    color: "#333",
    textAlign: "center",
  },
  processingContainer: {
    alignItems: "center",
    paddingVertical: 20,
  },
  processingText: {
    marginTop: 12,
    color: "#007AFF",
    fontSize: 14,
  },
  payButton: {
    width: "100%",
    height: 56,
  },
  unavailableBox: {
    backgroundColor: "#FFF3CD",
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: "#FFC107",
  },
  unavailableText: {
    fontSize: 16,
    color: "#856404",
    textAlign: "center",
  },
});
