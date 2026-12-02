import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {House, Settings, User, MonitorSmartphone, FileText} from "lucide-react";
import { useNavigate } from 'react-router-dom';

function Navbar({ brandText, navLinks }) {
  const { logout, user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const getIcon = (text) => {
    switch (text) {
      case "Home":
        return <House size = {20}/>
      case "Settings":
        return <Settings size = {20}/>
      case "Devices":
        return <MonitorSmartphone size = {20}/>
      case "Report":
        return <FileText size = {20}/>

    }
  }

  return (
      <nav
          className="navbar navbar-expand-lg navbar-dark"
          style = {{
            background: "#1f2329",
            boxShadow: "0 2px 8px rgba(0, 0, 0, 0.35)",
            fontFamily: "'Space Grotesk', sans-serif", fontWeight: 100
          }}

      >
        <div className="container-fluid px-3">

          {/*Logo*/}
          <Link to="/" className="navbar-brand">
            {brandText}
          </Link>

          {/*Mobile Toggler*/}
          <button
              className="navbar-toggler"
              type="button"
              data-bs-toggle="collapse"
              data-bs-target="#navbarNav"
              aria-controls="navbarNav"
              aria-expanded="false"
              aria-label="Toggle navigation"
          >
            <span className="navbar-toggler-icon"></span>
          </button>

          {/*Info on the right side*/}
          <div className="collapse navbar-collapse justify-content-end" id="navbarNav">
            <ul className="navbar-nav ms-auto align-items-center gap-1">

              {/*Icons*/}
              {navLinks.map((link, index) => (
                  <li className="nav-item" key={index}>
                    <Link
                        to={link.path}
                        className={`nav-link ${location.pathname === link.path ? 'active' : ''}`}
                        title = {link.text}
                    >
                      {getIcon(link.text)}
                    </Link>
                  </li>
              ))}

              {/*Email and logout*/}
              {user && (
                  <li className="nav-item dropdown ms-lg-1">
                    <a
                        className="nav-link dropdown-toggle p-1"
                        href = "#"
                        data-bs-toggle = "dropdown"
                        style = {{
                          fontSize: 13,
                          color: 'rgba(255, 255, 255, 0.85)'
                        }}
                    >
                      <User size={20}/>
                    </a>

                    <ul
                        className = "dropdown-menu dropdown-menu-end"
                        style = {{fontSize: 13, minWidth: 200}}
                    >
                      {/*Email*/}
                      <li>
                        <div
                            className="dropdown-item-text text-muted"
                            style = {{fontSize: 12}}
                        >
                          Signed in as
                        </div>
                      </li>
                      <li>
                        <div
                            className = "dropdown-item-text fw-semibold"
                            style = {{color: "black"}}
                        >
                          {user.email}
                        </div>
                      </li>

                      <li>
                        <hr className = "dropdown-divider" />
                      </li>

                      {/*Logout*/}
                      <li>
                        <button
                          onClick={() => navigate('/support')}
                          className="dropdown-item"
                        >
                          Support
                        </button>
                        <button
                            onClick = {logout}
                            className = "dropdown-item text-danger"
                        >
                          Log Out
                        </button>
                      </li>
                    </ul>
                  </li>
              )}
            </ul>
          </div>
        </div>
      </nav>
  );
}

export default Navbar;