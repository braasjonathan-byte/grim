# ios

- iOS builds run the bundled web code (the sync hook strips the live server URL) and gate purchase UI through `canOfferPurchases`; App Store review rejects remote-loaded apps and external payment for digital features, while Android keeps live loading and Stripe.
- Plugins come from CocoaPods (the barcode scanner has no Swift package); keep `ios.includePlugins` in the Capacitor config as the list of what ships.
