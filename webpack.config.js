// Copyright (C) 2017-2023 Smart code 203358507

const fs = require('fs');
const path = require('path');
const os = require('os');
const { randomBytes } = require('crypto');
const { execSync } = require('child_process');
const webpack = require('webpack');
const threadLoader = require('thread-loader');
const HtmlWebPackPlugin = require('html-webpack-plugin');
const MiniCssExtractPlugin = require('mini-css-extract-plugin');
const WorkboxPlugin = require('workbox-webpack-plugin');
const CopyWebpackPlugin = require('copy-webpack-plugin');
const TerserPlugin = require('terser-webpack-plugin');
const packageJson = require('./package.json');

const COMMIT_HASH = execSync('git rev-parse HEAD').toString().trim();
const DESKTOP_BUILD = process.env.PARTY_DESKTOP_BUILD === '1';
const ASSET_PATH = DESKTOP_BUILD ? randomBytes(20).toString('hex') : COMMIT_HASH;
const PARTY_VERSION_FILE = path.join(__dirname, 'desktop', 'version.txt');
const THEME_ASSETS = path.join(path.dirname(require.resolve('@stremio/themes')), 'assets');

const THREAD_LOADER = {
    loader: 'thread-loader',
    options: {
        name: 'shared-pool',
        workers: os.cpus().length,
    },
};

threadLoader.warmup(
    THREAD_LOADER.options,
    [
        'babel-loader',
        'ts-loader',
        'css-loader',
        'postcss-loader',
        'less-loader',
    ],
);

module.exports = (env, argv) => ({
    mode: argv.mode,
    devtool: argv.mode === 'production' ? 'source-map' : 'eval-source-map',
    entry: {
        main: './src/index.js',
        worker: '@stremio/stremio-core-web/worker'
    },
    output: {
        path: path.join(__dirname, 'build'),
        filename: `${ASSET_PATH}/scripts/[name].js`,
        clean: true,
    },
    module: {
        rules: [
            {
                test: /\.js$/,
                exclude: /node_modules/,
                use: [
                    THREAD_LOADER,
                    {
                        loader: 'babel-loader',
                        options: {
                            presets: [
                                '@babel/preset-env',
                                '@babel/preset-react'
                            ],
                        }
                    }
                ]
            },
            {
                test: /\.(ts|tsx)$/,
                exclude: /node_modules/,
                use: [
                    THREAD_LOADER,
                    {
                        loader: 'ts-loader',
                        options: {
                            happyPackMode: true,
                        }
                    }
                ]
            },
            {
                test: /\.less$/,
                exclude: /node_modules/,
                use: [
                    {
                        loader: MiniCssExtractPlugin.loader,
                        options: {
                            esModule: false
                        }
                    },
                    THREAD_LOADER,
                    {
                        loader: 'css-loader',
                        options: {
                            esModule: false,
                            importLoaders: 2,
                            modules: {
                                namedExport: false,
                                localIdentName: '[local]-[hash:base64:5]'
                            }
                        }
                    },
                    {
                        loader: 'postcss-loader',
                        options: {
                            postcssOptions: {
                                plugins: [
                                    ['cssnano', {
                                        preset: [
                                            'advanced',
                                            {
                                                autoprefixer: {
                                                    add: true,
                                                    remove: true,
                                                    flexbox: false,
                                                    grid: false
                                                },
                                                cssDeclarationSorter: true,
                                                calc: false,
                                                colormin: false,
                                                convertValues: false,
                                                discardComments: {
                                                    removeAll: true,
                                                },
                                                discardOverridden: false,
                                                discardUnused: false,
                                                mergeIdents: false,
                                                normalizeDisplayValues: false,
                                                normalizePositions: false,
                                                normalizeRepeatStyle: false,
                                                normalizeUnicode: false,
                                                normalizeUrl: false,
                                                reduceIdents: false,
                                                reduceInitial: false,
                                                zindex: false
                                            }
                                        ]
                                    }]
                                ]
                            }
                        }
                    },
                    {
                        loader: 'less-loader',
                        options: {
                            lessOptions: {
                                strictMath: true,
                                ieCompat: false
                            }
                        }
                    }
                ]
            },
            {
                test: /\.(ttf|woff2)$/,
                exclude: /node_modules/,
                type: 'asset/resource',
                generator: {
                    filename: 'fonts/[name][ext][query]'
                }
            },
            {
                test: /\.(png|jpe?g|svg)$/,
                exclude: /node_modules/,
                resourceQuery: /inline/,
                type: 'asset/inline'
            },
            {
                test: /\.(png|jpe?g|svg)$/,
                exclude: /node_modules/,
                resourceQuery: { not: [/inline/] },
                type: 'asset/resource',
                generator: {
                    filename: 'images/[name][ext][query]'
                }
            },
            {
                test: /\.(png|svg)$/,
                include: THEME_ASSETS,
                type: 'asset/resource',
                generator: {
                    filename: 'themes/[name].[contenthash:8][ext]'
                }
            },
            {
                test: /\.wasm$/,
                type: 'asset/resource',
                generator: {
                    filename: `${ASSET_PATH}/binaries/[name][ext][query]`
                }
            }
        ]
    },
    resolve: {
        extensions: ['.tsx', '.ts', '.js', '.json', '.less', '.wasm'],
        alias: {
            'theme-assets': fs.existsSync(THEME_ASSETS) ? THEME_ASSETS : path.dirname(THEME_ASSETS),
            'stremio': path.resolve(__dirname, 'src'),
            'stremio-router': path.resolve(__dirname, 'src', 'router')
        }
    },
    devServer: {
        host: process.env.PARTY_FIREBASE_EMULATOR === '1' ? '127.0.0.1' : '0.0.0.0',
        static: false,
        hot: false,
        server: process.env.PARTY_FIREBASE_EMULATOR === '1' ? 'http' : 'https',
        liveReload: false
    },
    optimization: {
        minimize: true,
        minimizer: [
            new TerserPlugin({
                test: /\.js$/,
                extractComments: false,
                terserOptions: {
                    ecma: 5,
                    mangle: true,
                    warnings: false,
                    output: {
                        comments: false,
                        beautify: false,
                        wrap_iife: true
                    }
                }
            })
        ]
    },
    plugins: [
        new webpack.ProgressPlugin(),
        new webpack.EnvironmentPlugin({
            SENTRY_DSN: null,
            PARTY_FIREBASE_CONFIG: null,
            PARTY_FIREBASE_EMULATOR: null,
            ...env,
            // Only the Windows app can be replaced by a newer ZIP.
            PARTY_VERSION: DESKTOP_BUILD ? fs.readFileSync(PARTY_VERSION_FILE, 'utf8').trim() : null,
            SERVICE_WORKER_DISABLED: DESKTOP_BUILD,
            DEBUG: argv.mode !== 'production',
            VERSION: packageJson.version,
            COMMIT_HASH,
            ASSET_PATH,
        }),
        new webpack.ProvidePlugin({
            Buffer: ['buffer', 'Buffer']
        }),
        argv.mode === 'production' && !DESKTOP_BUILD &&
            new WorkboxPlugin.GenerateSW({
                maximumFileSizeToCacheInBytes: 20000000,
                exclude: [/\.map$/, /^manifest.*\.js$/, /^themes\//],
                clientsClaim: true,
                skipWaiting: false,
                runtimeCaching: [{
                    urlPattern: /\/themes\/[^/]+\.[a-f0-9]{8}\.(png|svg)$/,
                    handler: 'CacheFirst',
                    options: {
                        cacheName: 'theme-images',
                        expiration: { maxEntries: 20 },
                    },
                }, {
                    urlPattern: /^https:\/\/(?:www\.)?gravatar\.com\/avatar\//,
                    handler: 'StaleWhileRevalidate',
                    options: {
                        cacheName: 'gravatar-images',
                        cacheableResponse: {
                            statuses: [0, 200],
                        },
                        expiration: {
                            maxEntries: 20,
                            maxAgeSeconds: 30 * 24 * 60 * 60,
                            purgeOnQuotaError: true,
                        },
                    },
                }],
            }),
        new CopyWebpackPlugin({
            patterns: [
                { from: 'assets/favicons', to: 'favicons' },
                { from: 'assets/images', to: 'images' },
                { from: 'assets/screenshots/*.webp', to: 'screenshots/[name][ext]' },
                { from: '.well-known', to: '.well-known' },
                { from: 'manifest.json', to: 'manifest.json' },
                // desktop/publish.ps1 reads the version from the ZIP.
                ...(DESKTOP_BUILD ? [{ from: PARTY_VERSION_FILE, to: 'version.txt' }] : []),
            ]
        }),
        new MiniCssExtractPlugin({
            filename: `${ASSET_PATH}/styles/[name].css`
        }),
        new HtmlWebPackPlugin({
            template: './src/index.html',
            inject: false,
            scriptLoading: 'blocking',
            faviconsPath: 'favicons',
            imagesPath: 'images',
        }),
    ].filter(Boolean)
});
