/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { BrowserRouter, Routes, Route } from 'react-router-dom';
import LandingPage from './components/LandingPage';
import ColumnPage from './components/ColumnPage';
import ColumnDetailPage from './components/ColumnDetailPage';
import ProductPage from './components/ProductPage';
import FAQPage from './components/FAQPage';
import ContactPage from './components/ContactPage';
import AboutPage from './components/AboutPage';
import PortfolioPage from './components/PortfolioPage';
import PortfolioDetailPage from './components/PortfolioDetailPage';
import AdminPage from './components/AdminPage';
import ScrollToTop from './components/ScrollToTop';

import { HelmetProvider } from 'react-helmet-async';

export default function App() {
  return (
    <HelmetProvider>
      <BrowserRouter>
        <ScrollToTop />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/columns" element={<ColumnPage />} />
          <Route path="/columns/:slug" element={<ColumnDetailPage />} />
          <Route path="/products" element={<ProductPage />} />
          <Route path="/portfolio" element={<PortfolioPage />} />
          <Route path="/portfolio/:slug" element={<PortfolioDetailPage />} />
          <Route path="/faq" element={<FAQPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/admin" element={<AdminPage />} />
        </Routes>
      </BrowserRouter>
    </HelmetProvider>
  );
}
