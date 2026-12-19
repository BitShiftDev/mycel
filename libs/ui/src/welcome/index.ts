/**
 * @mycel/ui/welcome: die Startseite ohne Vault als eigener Einstieg. Er steht nicht im Barrel von
 * `@mycel/ui`, damit `@defer` sie als Chunk nachladen kann, statt sie ins Startbundle zu ziehen
 * (Bauplan 9.1, Punkt 8; Falle „Startbundle“ in DEVELOPMENT.local.md).
 */
export { WelcomeScreen } from './welcome-screen';
