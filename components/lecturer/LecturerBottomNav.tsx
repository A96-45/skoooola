import { Button } from '@/components/ui/button';
import { motion } from 'framer-motion';
import { BookOpen, Calendar, Home, User, Users } from 'lucide-react';
import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

const LecturerBottomNav: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  const navigationItems = [
    { 
      icon: Home, 
      label: 'Home', 
      path: '/lecturer/dashboard',
    },
    { 
      icon: BookOpen, 
      label: 'Units', 
      path: '/lecturer/units',
    },
    { 
      icon: Users, 
      label: 'Students', 
      path: '/lecturer/students',
    },
    { 
      icon: Calendar, 
      label: 'Planner', 
      path: '/lecturer/planner',
    },
    { 
      icon: User, 
      label: 'Profile', 
      path: '/lecturer/profile',
    }
  ];

  return (
    <div className="fixed bottom-0 left-0 right-0 bg-[#0c0c0c]/90 backdrop-blur-xl border-t border-gray-800/50 z-50">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-around items-center p-3">
          {navigationItems.map((item, index) => (
            <motion.div
              key={index}
              whileTap={{ scale: 0.95 }}
              className="flex-1"
            >
              <Button
                variant="ghost"
                onClick={() => navigate(item.path)}
                className="w-full flex flex-col items-center gap-1 group relative py-1.5"
              >
                {location.pathname.includes(item.path) && (
                  <motion.div
                    layoutId="active-pill"
                    className="absolute top-0 left-0 right-0 h-full bg-[#00ffd0]/10 rounded-lg"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <item.icon 
                  className={`transition-all duration-300 transform group-hover:scale-110 ${
                    location.pathname.includes(item.path) 
                      ? 'text-[#00ffd0]' 
                      : 'text-gray-400 group-hover:text-white'
                  }`} 
                  size={20} 
                />
                <span className={`text-[10px] font-medium ${
                  location.pathname.includes(item.path)
                    ? 'text-[#00ffd0]'
                    : 'text-gray-400 group-hover:text-white'
                } transition-colors duration-300`}>
                  {item.label}
                </span>
              </Button>
            </motion.div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default LecturerBottomNav;