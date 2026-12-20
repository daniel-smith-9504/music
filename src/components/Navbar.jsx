import { useState, useEffect } from 'react';
import { MUSIC_SOURCES, DEFAULT_SOURCE } from '../config/sources';
import './Navbar.css';

// 音源列表见 ../config/sources.js（2026-12 已按 GD 音乐台最新音源更新）
const musicSources = MUSIC_SOURCES;

const Navbar = ({ onSearch, onViewChange, currentView, onThemeClick }) => {
  const [keyword, setKeyword] = useState('');
  const [source, setSource] = useState(DEFAULT_SOURCE);
  const [isMobile, setIsMobile] = useState(window.innerWidth <= 768);

  // 监听窗口大小变化
  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 768);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (keyword.trim()) {
      onSearch(keyword.trim(), source);
    }
  };

  return (
    <nav className="navbar">
      <div className="nav-container">
        <div className="logo" onClick={() => onViewChange('search')}>
          <i className="fas fa-music"></i>
          <span>音乐汇</span>
        </div>

        <form className="search-container" onSubmit={handleSearch}>
          <div className="search-wrapper">
            <input
              type="text"
              className="search-input"
              placeholder="搜索音乐、歌手、专辑..."
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
            />
            <select
              className="source-select"
              value={source}
              onChange={(e) => setSource(e.target.value)}
            >
              {musicSources.map(s => (
                <option key={s.value} value={s.value}>
                  {isMobile ? s.short : s.label}
                </option>
              ))}
            </select>
            <button type="submit" className="search-btn">
              <i className="fas fa-search"></i>
            </button>
          </div>
        </form>

        <div className="nav-menu">
          <button
            className={`nav-btn ${currentView === 'favorites' ? 'active' : ''}`}
            onClick={() => onViewChange('favorites')}
            title="我的收藏"
          >
            <i className="fas fa-heart"></i>
          </button>
          <button
            className={`nav-btn ${currentView === 'playlists' ? 'active' : ''}`}
            onClick={() => onViewChange('playlists')}
            title="收藏列表"
          >
            <i className="fas fa-list"></i>
          </button>
          <button
            className={`nav-btn ${currentView === 'recent' ? 'active' : ''}`}
            onClick={() => onViewChange('recent')}
            title="最近播放"
          >
            <i className="fas fa-history"></i>
          </button>
          <button
            className="nav-btn"
            onClick={onThemeClick}
            title="切换主题"
          >
            <i className="fas fa-palette"></i>
          </button>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;
