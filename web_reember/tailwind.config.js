module.exports = {
    content: ["./app/**/*.{js,jsx,ts,tsx}", "./components/**/*.{js,jsx,ts,tsx}"],
    theme: {
        extend: {
            colors: {
                primary: "#F37346",
                secondary: "#3F61AC",
                secondbrown: "#8B513B",
                bggrey: "#EEF1F4",
            },
            // fontFamily: {
            //     pextralight: ["var(--font-unbounded)", "sans-serif"],
            //     plight: ["var(--font-unbounded)", "sans-serif"],
            //     pregular: ["var(--font-unbounded)", "sans-serif"],
            //     pmedium: ["var(--font-unbounded)", "sans-serif"],
            //     psemibold: ["var(--font-unbounded)", "sans-serif"],
            //     pbold: ["var(--font-unbounded)", "sans-serif"],
            //     pextrabold: ["var(--font-unbounded)", "sans-serif"],
            //     pblack: ["var(--font-unbounded)", "sans-serif"],
            //     isecondary: ["var(--font-inter)", "sans-serif"],
            // },
            keyframes: {
                "scan-line": {
                    "0%": { top: "10%" },
                    "50%": { top: "90%" },
                    "100%": { top: "10%" },
                },
            },
            animation: {
                "scan-line": "scan-line 2s ease-in-out infinite",
            },
        },
    },
    plugins: [
        function ({ addUtilities }) {
            addUtilities({
                ".font-pextralight": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "200",
                },
                ".font-plight": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "300",
                },
                ".font-pregular": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "400",
                },
                ".font-pmedium": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "500",
                },
                ".font-psemibold": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "600",
                },
                ".font-pbold": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "700",
                },
                ".font-pextrabold": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "800",
                },
                ".font-pblack": {
                    fontFamily: "var(--font-unbounded), sans-serif",
                    fontWeight: "900",
                },
                ".font-isecondary": {
                    fontFamily: "var(--font-inter), sans-serif",
                    fontWeight: "400",
                },
            });
        },
    ],
};