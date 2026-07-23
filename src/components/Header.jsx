import logo from '../assets/logo.png';

export default function Header() {
  return (
    <header className="app-header">
      <img src={logo} alt="Sports at LUMS" className="app-logo" />
      <div className="app-title-block">
        <h1 className="app-title">Sports at LUMS</h1>
        <p className="app-subtitle">Bracket draw &amp; match scheduling engine</p>
      </div>
    </header>
  );
}
