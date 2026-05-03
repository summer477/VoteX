import React, { useState, useEffect } from 'react';
import { BrowserProvider } from 'ethers';
import { Routes, Route, useNavigate, useLocation } from 'react-router-dom';
import VoteDetail from './VoteDetail';
import InitiateVote from './InitiateVote';
import VoteList from './VoteList';
import VotingContract from './core/VotingContract';
import { WindowWithEthereum } from './core/types';
import { ProgressProvider, useProgress, ProgressIndicator } from './ProgressContext';
import './styles/App.css';

// 扩展以太坊提供者接口以包含钱包标识
interface EthereumProvider {
  isMetaMask?: boolean;
  isTalisman?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
}

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

const AppContent: React.FC = () => {
  const [account, setAccount] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [contract, setContract] = useState<VotingContract | null>(null);
  // 检测是否有任何以太坊钱包可用
  const [hasWallet, setHasWallet] = useState(() => {
    return !!window.ethereum;
  });
  // 识别当前钱包类型
  const [walletType, setWalletType] = useState<'metamask' | 'talisman' | 'unknown' | null>(() => {
    if (!window.ethereum) return null;
    if (window.ethereum.isTalisman) return 'talisman';
    if (window.ethereum.isMetaMask) return 'metamask';
    return 'unknown';
  });

  const navigate = useNavigate();
  const location = useLocation();
  const { isVisible, steps, currentStep, title } = useProgress();

  useEffect(() => {
    // 在页面获得焦点时检查钱包状态，处理用户可能在使用过程中安装/切换扩展的情况
    const checkWallet = () => {
      const eth = window.ethereum;
      const available = !!eth;
      setHasWallet(available);
      if (available) {
        if (eth?.isTalisman) setWalletType('talisman');
        else if (eth?.isMetaMask) setWalletType('metamask');
        else setWalletType('unknown');
      } else {
        setWalletType(null);
      }
    };

    // 初始检查
    checkWallet();

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        checkWallet();
      }
    });

    // 监听 accountsChanged 事件，自动更新账户状态
    if (window.ethereum) {
      const handleAccountsChanged = (accounts: unknown) => {
        if (Array.isArray(accounts) && accounts.length > 0) {
          setAccount(accounts[0] as string);
          // 自动初始化合约
          if (!contract) {
            initializeContract();
          }
        } else {
          setAccount(null);
          setContract(null);
        }
      };
      
      const handleChainChanged = () => {
        // 链变更时重新初始化合约
        if (account) {
          initializeContract();
        }
      };
      
      window.ethereum.on?.('accountsChanged', handleAccountsChanged);
      window.ethereum.on?.('chainChanged', handleChainChanged);
      
      return () => {
        window.ethereum?.removeListener?.('accountsChanged', handleAccountsChanged);
        window.ethereum?.removeListener?.('chainChanged', handleChainChanged);
      };
    }
  }, [account, contract]);

  // 初始化合约实例
  const initializeContract = async () => {
    try {
      const contractInstance = await VotingContract.getInstance();
      setContract(contractInstance);
    } catch (err) {
      console.error('合约初始化失败:', err);
    }
  };

  // 连接钱包并初始化合约实例
  const connectWallet = async () => {
    if (!hasWallet) {
      alert('请先安装以太坊钱包（如 MetaMask 或 Talisman）');
      return;
    }

    try {
      setIsLoading(true);
      const eth = window.ethereum;
      if (!eth) throw new Error('No wallet found');

      // 请求权限，强制显示账户选择窗口
      await eth.request({
        method: 'wallet_requestPermissions',
        params: [{ eth_accounts: {} }]
      });
      // 请求用户授权连接钱包
      await eth.request({ method: 'eth_requestAccounts' });

      const provider = new BrowserProvider(eth);
      const signer = await provider.getSigner();
      const address = await signer.getAddress();
      setAccount(address);

      // 验证网络是否为本地开发网络
      const network = await provider.getNetwork();
      if (network.chainId !== BigInt(1337) && network.chainId !== BigInt(5777)) {
        alert('请切换到本地网络（Ganache）');
        return;
      }

      // 获取合约单例实例
      const contractInstance = await VotingContract.getInstance();
      setContract(contractInstance);
    } catch (error) {
      console.error('Wallet connection error:', error);
      alert('钱包连接失败，请重试');
    } finally {
      setIsLoading(false);
    }
  };

  // 根据钱包类型获取显示名称和图标
  const getWalletDisplay = () => {
    if (walletType === 'talisman') return { name: 'Talisman', icon: '/metamask.png' };
    if (walletType === 'metamask') return { name: 'MetaMask', icon: '/metamask.png' };
    if (walletType === 'unknown') return { name: '钱包', icon: '/metamask.png' };
    return { name: '钱包', icon: '/metamask.png' }; // 默认使用 MetaMask 图标
  };

  const { name: walletName, icon: walletIcon } = getWalletDisplay();

  return (
    <div className={`app ${!account ? 'app--with-bg' : ''}`}>
      <header className="header">
        {/* 左侧logo */}
        <div className="header__logo">
          chainVote
        </div>
        
        {/* 右侧认证区域 */}
        <div className="header__auth">
          {/* 只有在登录状态且不在首页时显示返回首页按钮 */}
          {account && location.pathname !== '/' && (
            <button className="btn btn-back" onClick={() => navigate('/')}>
              ← 首页
            </button>
          )}
          
          {account ? (
            // 已连接钱包状态
            <div className="auth-connected">
              <div className="account-info">
                <img src={walletIcon} alt={walletName} className="header__icon" />
                <span className="account-address">{account.slice(0, 6)}...{account.slice(-4)}</span>
              </div>
              <button className="btn btn-logout" onClick={() => {
                setAccount(null);
                setContract(null);
                navigate('/');
              }}>
                退出
              </button>
            </div>
          ) : (
            // 未连接钱包状态 - 合并的登录按钮
            <button className="btn btn-primary" onClick={connectWallet} disabled={isLoading}>
              {isLoading ? '连接中...' : `连接 ${walletName}`}
            </button>
          )}
        </div>
      </header>

      {/* 进度指示器组件，用于显示操作进度 */}
      <ProgressIndicator
        visible={isVisible}
        steps={steps}
        currentStep={currentStep}
        title={title}
      />

      <main className="main">
        {/* 根据钱包连接状态展示不同内容 */}
        {!hasWallet ? (
          <div className="welcome">
            <h1 className="welcome__title">chainVote</h1>
            <p className="welcome__text">请安装以太坊钱包（如 MetaMask 或 Talisman）以继续</p>
          </div>
        ) : !account ? (
          // 未连接钱包时显示欢迎页
          <div className="welcome">
            <h1 className="welcome__title">chainVote</h1>
            <p className="welcome__subtitle">去中心化投票系统</p>
            <p className="welcome__text">欢迎使用 chainVote，安全、透明的区块链投票解决方案</p>
            <div className="welcome__actions">
              <button className="btn btn-primary" onClick={connectWallet} disabled={isLoading}>
                {isLoading ? '连接中...' : `连接 ${walletName}`}
              </button>
            </div>
          </div>
        ) : (
          // 已连接钱包时根据路由显示不同页面
          <Routes>
            <Route path="/" element={<VoteList contract={contract!} />} />
            <Route path="/vote/:voteId" element={<VoteDetail account={account} />} />
            <Route path="/create" element={<InitiateVote account={account} />} />
          </Routes>
        )}
      </main>
    </div>
  );
};

// 应用根组件，使用ProgressProvider包装内容组件
const App: React.FC = () => {
  return (
    <ProgressProvider>
      <AppContent />
    </ProgressProvider>
  );
};

export default App;