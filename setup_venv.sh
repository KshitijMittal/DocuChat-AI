#!/bin/bash

echo "Creating virtual environment..."
python3 -m venv venv

echo ""
echo "Activating virtual environment..."
source venv/bin/activate

echo ""
echo "Installing dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo ""
echo "Virtual environment setup complete!"
echo ""
echo "To activate in the future, run:"
echo "  source venv/bin/activate"
echo ""
echo "To run the application:"
echo "  uvicorn api.main:app --reload --port 8000"

